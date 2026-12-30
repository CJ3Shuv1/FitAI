package de.cjlauncher.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Wetter von open-meteo.com. */
final class Weather {
    String now = "";
    final List<String[]> hours = new ArrayList<>();

    static String url(String lat, String lon) {
        return "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon
            + "&current=temperature_2m,weather_code,precipitation&hourly=temperature_2m,weather_code,precipitation_probability,precipitation"
            + "&forecast_hours=12&timezone=auto";
    }

    static Weather parse(String json) throws JSONException {
        JSONObject o = new JSONObject(json), c = o.getJSONObject("current"), h = o.getJSONObject("hourly");
        JSONArray time = h.getJSONArray("time"), temp = h.getJSONArray("temperature_2m"), code = h.getJSONArray("weather_code"),
            prob = h.getJSONArray("precipitation_probability"), rain = h.getJSONArray("precipitation");
        Weather w = new Weather();
        int cur = c.getInt("weather_code");
        boolean wet = cur >= 51;
        String later = null;
        for (int i = 0; i < time.length(); i++) {
            String clock = Integer.parseInt(time.getString(i).substring(11, 13)) + " Uhr";
            int k = code.optInt(i), chance = prob.optInt(i);
            w.hours.add(new String[] {clock, Math.round(temp.optDouble(i, 0)) + "°", text(k), chance >= 10 ? chance + " %" : ""});
            if (i > 0 && later == null && chance >= 50 && rain.optDouble(i, 0) >= 0.1) later = (snow(k) ? "Schnee" : "Regen") + " ab " + clock;
        }
        w.now = Math.round(c.getDouble("temperature_2m")) + "°  " + (!wet && later != null ? later : text(cur));
        return w;
    }

    private static boolean snow(int k) {
        return (k >= 71 && k <= 77) || k == 85 || k == 86;
    }

    static String text(int k) {
        if (k == 0) return "klar";
        if (k <= 2) return "leicht bewölkt";
        if (k == 3) return "bewölkt";
        if (k <= 48) return "Nebel";
        if (k <= 57) return "Nieselregen";
        if (snow(k)) return "Schnee";
        if (k >= 95) return "Gewitter";
        return "Regen";
    }

    /** Name, Breite, Länge; null, wenn es den Ort nicht gibt. */
    static String[] find(String place) throws IOException, JSONException {
        JSONArray r = new JSONObject(get("https://geocoding-api.open-meteo.com/v1/search?count=1&language=de&name=" + URLEncoder.encode(place, "UTF-8"))).optJSONArray("results");
        if (r == null || r.length() == 0) return null;
        JSONObject o = r.getJSONObject(0);
        // Zwei Nachkommastellen, rund 1 km: genauer muss es niemand wissen
        return new String[] {o.getString("name"), round(o.getDouble("latitude")), round(o.getDouble("longitude"))};
    }

    private static String round(double d) {
        return String.valueOf(Math.round(d * 100) / 100.0);
    }

    static String get(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(8000);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0 && out.size() < 1 << 20; ) out.write(b, 0, n);
            return out.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }
}
