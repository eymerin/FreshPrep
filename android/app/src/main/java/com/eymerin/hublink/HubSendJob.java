package com.eymerin.hublink;

import android.Manifest;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;

/**
 * Sends what's waiting for the Hub with the app closed. Copied from hub/packages/android: change it
 * there. Android runs it once there's a network, and it's only set while something is waiting, so it
 * never looks for work. The app needs, in its manifest:
 * &lt;service android:name="com.eymerin.hublink.HubSendJob" android:exported="false" android:permission="android.permission.BIND_JOB_SERVICE" /&gt;
 * ACCESS_NETWORK_STATE, or Android refuses a job that waits for the network; and
 * RECEIVE_BOOT_COMPLETED, so that a change made offline still goes after a restart.
 */
public class HubSendJob extends JobService {
    private static final int ID = 96;
    /** The open app sends by itself within a few seconds, and then there's nothing left for this. */
    static final long APP_FIRST_MS = 10_000;
    private static final long RETRY_MS = 30_000; // doubled by Android each time
    private static final int TIMEOUT_MS = 15_000;

    /** Sends what's waiting, `wait` from now or later. With nothing waiting, takes the job back. */
    static void plan(Context ctx, long wait) {
        JobScheduler jobs = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (jobs == null) return;
        try {
            if (new HubQueue(ctx).isEmpty()) {
                jobs.cancel(ID);
                return;
            }
            JobInfo.Builder job = new JobInfo.Builder(ID, new ComponentName(ctx, HubSendJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setBackoffCriteria(RETRY_MS, JobInfo.BACKOFF_POLICY_EXPONENTIAL);
            if (wait > 0) job.setMinimumLatency(wait);
            boolean lasts = ctx.checkPermission(Manifest.permission.RECEIVE_BOOT_COMPLETED, android.os.Process.myPid(), android.os.Process.myUid()) == PackageManager.PERMISSION_GRANTED;
            jobs.schedule(job.setPersisted(lasts).build());
        } catch (RuntimeException e) {
            Log.w("HubSend", "Couldn't set the job: " + e.getClass().getSimpleName()); // the app sends it when it's next opened
        }
    }

    /** A tap on the app's widget. Sends what the app wrote for it ahead of time, if it's sharing with the Hub. */
    public static void tapped(Context ctx, String key, long at) {
        if (new HubQueue(ctx).tapped(key, at)) plan(ctx, 0);
    }

    static HubSender sender(Context ctx) {
        HubVaultPlugin.Vault vault = new HubVaultPlugin.Vault(ctx);
        HubSender.SignIn signIn = new HubSender.SignIn() {
            @Override public boolean has(String name) { return vault.has(name); }
            @Override public String get(String name) { return vault.get(name); }
            @Override public boolean swap(String name, String from, String to) { return vault.swap(name, from, to); }
        };
        return new HubSender(signIn, new HubQueue(ctx), HubSendJob::post, System::currentTimeMillis);
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            HubSender sender = sender(this);
            HubSender.Result result = sender.run();
            if (sender.sent > 0) HubLinkPlugin.ask(this, "sent");
            jobFinished(params, result == HubSender.Result.RETRY);
        }).start();
        return true;
    }

    /** The network went, or Android needs the phone for something else: again later. */
    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    private static HubSender.Answer post(String url, JSONObject headers, String body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setRequestMethod("POST");
            c.setConnectTimeout(TIMEOUT_MS);
            c.setReadTimeout(TIMEOUT_MS);
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            for (Iterator<String> it = headers.keys(); it.hasNext(); ) {
                String name = it.next();
                c.setRequestProperty(name, headers.optString(name));
            }
            try (OutputStream out = c.getOutputStream()) {
                out.write(body.getBytes(StandardCharsets.UTF_8));
            }
            int status = c.getResponseCode();
            try (InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream()) {
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                for (int n; in != null && (n = in.read(buffer)) > 0; ) all.write(buffer, 0, n);
                return new HubSender.Answer(status, all.toString("UTF-8"));
            }
        } finally {
            c.disconnect();
        }
    }
}
