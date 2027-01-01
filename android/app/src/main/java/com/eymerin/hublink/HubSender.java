package com.eymerin.hublink;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * Sends what's waiting for the Hub, the way client.ts does, and renews the sign-in. Copied from
 * hub/packages/android: change it there. No Android in here, so the Hub's HubSenderTest can run it.
 *
 * A renewal key works once, and using an old one ends the sign-in. So every renewal in the app goes
 * through renew(), the page's too: one at a time, from what's saved, and saved before anyone uses it.
 */
final class HubSender {
    /** Where the sign-in is kept: HubVaultPlugin's vault. */
    interface SignIn {
        boolean has(String name);
        String get(String name);
        boolean swap(String name, String from, String to);
    }

    /** What's waiting: HubQueue. */
    interface Waiting {
        /** {url, key, app, version, contracts, session}, or null when this app isn't sharing. */
        JSONObject config();
        /** Oldest first. */
        List<JSONObject> next(int max);
        void sent(List<String> ids);
        void stop();
    }

    interface Http {
        Answer post(String url, JSONObject headers, String body) throws IOException;
    }

    interface Clock {
        long now();
    }

    static final class Answer {
        final int status;
        final String body;

        Answer(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    /** What renewing came to: the server's status (0 for no answer), and the sign-in to use if it's 200. */
    static final class Renewed {
        final int status;
        final JSONObject session;

        Renewed(int status, JSONObject session) {
            this.status = status;
            this.session = session;
        }

        /** The Hub said no, and asking again won't help. */
        boolean over() {
            return status == 400 || status == 401 || status == 403;
        }
    }

    enum Result { DONE, RETRY }

    private static final int BATCH = 100;
    private static final long MARGIN_S = 60;
    private static final Object SENDING = new Object();
    private static final Object RENEWING = new Object();

    private final SignIn signIn;
    private final Waiting waiting;
    private final Http http;
    private final Clock clock;
    /** How many went out. */
    int sent;

    HubSender(SignIn signIn, Waiting waiting, Http http, Clock clock) {
        this.signIn = signIn;
        this.waiting = waiting;
        this.http = http;
        this.clock = clock;
    }

    /** Sends everything waiting. RETRY when the network or the Hub is having trouble. Never on the main thread. */
    Result run() {
        synchronized (SENDING) {
            try {
                return send();
            } catch (IOException e) {
                return Result.RETRY;
            } catch (JSONException e) {
                return Result.DONE; // something saved can't be read. The app saves it again when it opens.
            }
        }
    }

    private Result send() throws IOException, JSONException {
        while (true) {
            JSONObject config = waiting.config(); // read each time: they may have disconnected meanwhile
            if (config == null) return Result.DONE;
            List<JSONObject> batch = waiting.next(BATCH);
            if (batch.isEmpty()) return Result.DONE;
            String name = config.getString("session");
            if (!signIn.has(name)) {
                waiting.stop(); // signed out
                return Result.DONE;
            }
            String saved = signIn.get(name);
            if (saved == null) return Result.DONE; // the phone won't open it right now: leave it to the app
            JSONObject session = new JSONObject(saved);

            boolean renewed = false;
            if (session.getLong("expiresAt") - MARGIN_S <= clock.now() / 1000) {
                Renewed r = renew(config, session.getString("refreshToken"));
                if (r.status != 200) return stopOrRetry(r);
                session = r.session;
                renewed = true;
            }
            Answer a = post(config, session, batch);
            if (a.status == 401 && !renewed) {
                Renewed r = renew(config, session.getString("refreshToken"));
                if (r.status != 200) return stopOrRetry(r);
                a = post(config, r.session, batch);
            }
            if (a.status == 401) {
                waiting.stop(); // turned off in the Hub. The app says so when it's next opened.
                return Result.DONE;
            }
            if (a.status >= 400 && a.status < 500 && a.status != 408 && a.status != 429) return Result.DONE; // trying again won't change it
            if (a.status < 200 || a.status >= 300) return Result.RETRY;

            JSONObject answer = new JSONObject(a.body);
            List<String> done = new ArrayList<>();
            JSONArray accepted = answer.optJSONArray("accepted");
            for (int i = 0; accepted != null && i < accepted.length(); i++) done.add(accepted.getString(i));
            sent += done.size();
            // A refused event must never hold up the rest. The Hub shows it on its apps page.
            JSONArray rejected = answer.optJSONArray("rejected");
            for (int i = 0; rejected != null && i < rejected.length(); i++) {
                String id = rejected.getJSONObject(i).optString("id");
                if (!id.isEmpty()) done.add(id);
            }
            if (done.isEmpty()) return Result.DONE; // nothing acknowledged: don't go round and round
            waiting.sent(done);
        }
    }

    /** Leaves the sign-in itself alone either way: only the app ends one, so it can say why. */
    private Result stopOrRetry(Renewed r) {
        if (!r.over()) return Result.RETRY;
        waiting.stop();
        return Result.DONE;
    }

    private Answer post(JSONObject config, JSONObject session, List<JSONObject> batch) throws IOException, JSONException {
        JSONObject headers = new JSONObject()
                .put("apikey", config.getString("key"))
                .put("Authorization", "Bearer " + session.getString("accessToken"))
                .put("x-app-version", config.optString("version"))
                .put("x-contracts-version", config.optString("contracts"));
        return http.post(config.getString("url") + "/functions/v1/ingest-events", headers, new JSONObject().put("events", new JSONArray(batch)).toString());
    }

    /**
     * A working sign-in in place of the one with this renewal key. If it was renewed meanwhile, that one
     * is the answer and nothing is sent. Null session and status 0: nothing saved here, or no answer.
     */
    Renewed renew(JSONObject config, String spent) throws JSONException {
        synchronized (RENEWING) {
            String name = config.getString("session");
            String saved = signIn.get(name);
            if (saved == null) return new Renewed(0, null);
            JSONObject session = new JSONObject(saved);
            if (!session.getString("refreshToken").equals(spent)) return new Renewed(200, session);

            Answer a;
            JSONObject data;
            try {
                a = http.post(config.getString("url") + "/auth/v1/token?grant_type=refresh_token", new JSONObject().put("apikey", config.getString("key")),
                        new JSONObject().put("refresh_token", spent).toString());
                if (a.status != 200) return new Renewed(a.status, null);
                data = new JSONObject(a.body);
            } catch (IOException | JSONException e) {
                return new Renewed(0, null); // no answer, or half of one. The Hub takes the same key again in that case.
            }
            String access = data.optString("access_token");
            String refresh = data.optString("refresh_token");
            if (access.isEmpty() || refresh.isEmpty()) return new Renewed(0, null);
            long expires = data.optLong("expires_at");
            JSONObject user = data.optJSONObject("user");
            String email = user == null ? "" : user.optString("email");
            JSONObject next = new JSONObject()
                    .put("accessToken", access)
                    .put("refreshToken", refresh)
                    .put("expiresAt", expires > 0 ? expires : clock.now() / 1000 + data.optLong("expires_in", 3600))
                    .put("email", email.isEmpty() ? session.optString("email") : email);
            if (signIn.swap(name, saved, next.toString()) || saved.equals(signIn.get(name))) return new Renewed(200, next);
            return new Renewed(0, null); // signed out, or in again, while this was on its way
        }
    }
}
