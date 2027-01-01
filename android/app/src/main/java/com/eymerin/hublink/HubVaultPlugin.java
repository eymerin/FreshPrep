package com.eymerin.hublink;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;

import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.atomic.AtomicInteger;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Keeps saved sign-ins encrypted, with a key the Android Keystore never gives out. Copied from
 * hub/packages/android: change it there. client.ts (vaultStorage) is the other half.
 *
 * It's a plain window.HubVault object, not plugin methods, because the page has to read the sign-in
 * before it draws and plugin calls only answer later. Every frame in the page could call it, so an
 * app that shows other people's pages in a frame must not use it.
 *
 * The app also needs, in its manifest, android:dataExtractionRules and android:fullBackupContent that
 * leave hub_vault.xml out: the key stays on this phone, so a copy would be useless anywhere else.
 */
@CapacitorPlugin(name = "HubVault")
public class HubVaultPlugin extends Plugin {
    private static final String ALIAS = "hub-vault";
    private static final String FILE = "hub_vault";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int IV_BYTES = 12;

    /** Runs before the page loads, so the page always finds window.HubVault. */
    @Override
    public void load() {
        if (Build.VERSION.SDK_INT >= 23) getBridge().getWebView().addJavascriptInterface(new Vault(getContext()), "HubVault");
    }

    /**
     * Its methods never throw: the page falls back to its own storage when they say no. The page and
     * the background send (HubSendJob.java) each have one, so they take turns on the class, not the object.
     */
    static class Vault {
        private static final AtomicInteger CHANGES = new AtomicInteger();
        private final SharedPreferences prefs;

        Vault(Context ctx) {
            prefs = ctx.getSharedPreferences(FILE, Context.MODE_PRIVATE);
        }

        /** Null when there's nothing, or it can't be opened (its key is gone, or the phone said no). */
        @JavascriptInterface
        public String get(String name) {
            synchronized (Vault.class) {
                return open(name);
            }
        }

        private String open(String name) {
            String saved = prefs.getString(name, null);
            if (saved == null) return null;
            try {
                byte[] all = Base64.decode(saved, Base64.NO_WRAP);
                Cipher c = Cipher.getInstance(CIPHER);
                c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, IV_BYTES));
                c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
                return new String(c.doFinal(all, IV_BYTES, all.length - IV_BYTES), StandardCharsets.UTF_8);
            } catch (Exception e) {
                Log.w("HubVault", "Couldn't open a saved sign-in: " + e.getClass().getSimpleName());
                return null;
            }
        }

        /** True once it's on disk: a renewed sign-in replaces one that no longer works. */
        @JavascriptInterface
        public boolean set(String name, String value) {
            synchronized (Vault.class) {
                return save(name, value);
            }
        }

        private boolean save(String name, String value) {
            try {
                Cipher c = Cipher.getInstance(CIPHER);
                c.init(Cipher.ENCRYPT_MODE, key());
                c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
                byte[] iv = c.getIV();
                byte[] body = c.doFinal(value.getBytes(StandardCharsets.UTF_8));
                if (iv.length != IV_BYTES) return false;
                byte[] all = new byte[IV_BYTES + body.length];
                System.arraycopy(iv, 0, all, 0, IV_BYTES);
                System.arraycopy(body, 0, all, IV_BYTES, body.length);
                if (!prefs.edit().putString(name, Base64.encodeToString(all, Base64.NO_WRAP)).commit()) return false;
                CHANGES.incrementAndGet();
                return true;
            } catch (Exception e) {
                Log.w("HubVault", "Couldn't save a sign-in: " + e.getClass().getSimpleName());
                return false;
            }
        }

        @JavascriptInterface
        public boolean remove(String name) {
            synchronized (Vault.class) {
                if (!prefs.contains(name)) return true;
                CHANGES.incrementAndGet();
                return prefs.edit().remove(name).commit();
            }
        }

        /** Goes up with every change, so the page knows when what it remembers is old. */
        @JavascriptInterface
        public int changes() {
            return CHANGES.get();
        }

        boolean has(String name) {
            return prefs.contains(name);
        }

        /** Saves only over what was there before: someone may have signed out or in again meanwhile. */
        boolean swap(String name, String from, String to) {
            synchronized (Vault.class) {
                return from.equals(open(name)) && save(name, to);
            }
        }

        private static SecretKey key() throws Exception {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            SecretKey saved = (SecretKey) store.getKey(ALIAS, null);
            if (saved != null) return saved;
            KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            maker.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
            return maker.generateKey();
        }
    }
}
