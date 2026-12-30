package de.cjlauncher.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** Verbindung zu FitAI. Gespeichert wird nur der Anmeldeschlüssel, nie das Passwort. */
final class FitAi {
    static String base = "https://fit-ai-orcin.vercel.app";

    interface Done {
        /** Genau eines von beiden ist gesetzt. */
        void take(JSONObject ok, String error);
    }

    private static final class Denied extends IOException {}

    private final SharedPreferences p;
    private final Handler ui = new Handler(Looper.getMainLooper());
    /** Nacheinander, damit ein Schlüssel nie doppelt erneuert wird. */
    private final ExecutorService line = Executors.newSingleThreadExecutor();

    FitAi(Context c) {
        p = c.getSharedPreferences("fitai", Context.MODE_PRIVATE);
    }

    boolean signedIn() {
        return p.contains("refresh");
    }

    void signOut() {
        p.edit().clear().apply();
    }

    /** Letzte Liste, damit sofort etwas dasteht. */
    JSONObject cached() {
        try {
            return new JSONObject(p.getString("list", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    void login(String email, String password, Done done) {
        run(done, () -> {
            JSONObject r = post(new JSONObject().put("op", "login").put("email", email).put("password", password), null);
            keep(r);
            return r;
        });
    }

    void call(JSONObject body, Done done) {
        run(done, () -> {
            if (!signedIn()) throw new Denied();
            JSONObject r;
            try {
                r = post(body, p.getString("access", ""));
            } catch (Denied e) {
                try {
                    keep(post(new JSONObject().put("op", "refresh").put("refresh", p.getString("refresh", "")), null));
                } catch (Denied gone) {
                    signOut();
                    throw gone;
                }
                r = post(body, p.getString("access", ""));
            }
            if ("list".equals(body.optString("op")) && signedIn()) p.edit().putString("list", r.toString()).apply();
            return r;
        });
    }

    private void keep(JSONObject r) throws JSONException {
        p.edit().putString("access", r.getString("access")).putString("refresh", r.getString("refresh")).commit();
    }

    private interface Work {
        JSONObject get() throws IOException, JSONException;
    }

    /** Fehlermeldung vom Server, die man so anzeigen kann. */
    private static final class Told extends IOException {
        Told(String s) {
            super(s);
        }
    }

    private void run(Done done, Work w) {
        line.execute(() -> {
            JSONObject ok = null;
            String error = null;
            try {
                ok = w.get();
            } catch (Denied e) {
                error = "Bitte melde dich mit deinem FitAI-Konto an.";
            } catch (Told e) {
                error = e.getMessage();
            } catch (IOException e) {
                error = "Keine Verbindung zu FitAI.";
            } catch (JSONException e) {
                error = "FitAI antwortet gerade nicht richtig.";
            }
            JSONObject o = ok;
            String s = error;
            ui.post(() -> done.take(o, s));
        });
    }

    private static JSONObject post(JSONObject body, String token) throws IOException, JSONException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + "/api/launcher").openConnection();
        try {
            c.setConnectTimeout(10_000);
            c.setReadTimeout(20_000);
            c.setInstanceFollowRedirects(false);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
            c.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
            int code = c.getResponseCode();
            try (InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] b = new byte[8192];
                if (in != null) for (int n; (n = in.read(b)) > 0 && out.size() < 1 << 20; ) out.write(b, 0, n);
                if (code == 401 && token != null || code == 401 && "refresh".equals(body.optString("op"))) throw new Denied();
                if (code == 404 || (code >= 300 && code < 400)) throw new Told("Die neue FitAI-Version ist noch nicht online.");
                JSONObject r = new JSONObject(out.toString("UTF-8"));
                if (code >= 400) throw new Told(r.optString("error", "Das hat nicht geklappt."));
                return r;
            }
        } finally {
            c.disconnect();
        }
    }
}
