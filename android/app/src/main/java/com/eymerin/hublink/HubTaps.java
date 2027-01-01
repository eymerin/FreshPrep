package com.eymerin.hublink;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

/**
 * Turns a tap on a widget into the events the app would make for it. The app writes them ahead of time
 * (PhoneTaps in client.ts) and this only fills in when it happened, so both have the same ids and the
 * Hub keeps one. Copied from hub/packages/android: change it there. No Android in here, for the tests.
 */
final class HubTaps {
    private static final UUID NAMESPACE = UUID.fromString("3f1c2a6e-8a4b-5d2e-9c7f-1b6d4e8a2c90"); // HUB_NAMESPACE in index.ts
    private static final long MINUTE = 60_000;

    private HubTaps() {}

    /** The events for a tap, and `all` changed to match it. Empty when nothing was written for it. */
    static JSONArray events(JSONObject all, String key, long now) throws JSONException {
        JSONArray out = new JSONArray();
        JSONObject taps = all.optJSONObject("taps");
        JSONObject tap = taps == null ? null : taps.optJSONObject(key);
        if (tap == null) return out;
        taps.remove(key);

        long at = Math.max(now, tap.optLong("from"));
        long until = tap.optLong("until", Long.MAX_VALUE);
        // Past midnight on a day that isn't over yet: the last minute of that day, as in Brobot's onDate.
        if (at >= until) at = until - MINUTE + Math.min(MINUTE - 1000, (at - until) / 600);
        JSONObject event = tap.getJSONObject("event");
        String stamp = tap.optString("stamp");
        if (!stamp.isEmpty()) event.getJSONObject("payload").put(stamp, iso(now));
        out.put(timed(event, at));

        JSONObject spot = tap.optJSONObject("list");
        JSONObject list = spot == null ? null : all.getJSONObject("lists").optJSONObject(spot.getString("record"));
        if (list != null) {
            JSONObject whole = list.getJSONObject("event");
            whole.getJSONObject("payload").getJSONArray("meals").getJSONObject(spot.getInt("index")).put("eaten", true);
            long n = Math.max(now, list.getLong("n") + 1); // as createRevisions does
            list.put("n", n);
            whole.put("id", id(whole.getString("app") + ":" + whole.getString("type") + ":" + spot.getString("record") + "#" + n));
            out.put(timed(new JSONObject(whole.toString()), now)); // a copy: the next tap changes this one
        }
        return out;
    }

    private static JSONObject timed(JSONObject event, long at) throws JSONException {
        return event.put("occurredAt", iso(at))
                .put("localDate", new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(at)))
                .put("tzOffsetMin", TimeZone.getDefault().getOffset(at) / MINUTE);
    }

    private static String iso(long at) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(at));
    }

    /** uuidV5 in index.ts. */
    static String id(String name) {
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-1");
            for (long half : new long[]{NAMESPACE.getMostSignificantBits(), NAMESPACE.getLeastSignificantBits()}) {
                for (int shift = 56; shift >= 0; shift -= 8) sha.update((byte) (half >>> shift));
            }
            byte[] h = sha.digest(name.getBytes(StandardCharsets.UTF_8));
            h[6] = (byte) (h[6] & 0x0f | 0x50);
            h[8] = (byte) (h[8] & 0x3f | 0x80);
            long high = 0, low = 0;
            for (int i = 0; i < 8; i++) high = high << 8 | h[i] & 0xff;
            for (int i = 8; i < 16; i++) low = low << 8 | h[i] & 0xff;
            return new UUID(high, low).toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e); // every Android has it
        }
    }
}
