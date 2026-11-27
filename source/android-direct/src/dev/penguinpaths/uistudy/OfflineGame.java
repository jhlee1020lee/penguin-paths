package dev.penguinpaths.uistudy;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Base64;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Serves only the signed, self-contained game on the device's IPv4 loopback. */
final class OfflineGame {
    private static OfflineGame instance;
    private final Context context;
    private final String prefix;
    private final ServerSocket socket;
    private final ThreadPoolExecutor clients = new ThreadPoolExecutor(2, 4, 30, TimeUnit.SECONDS,
            new ArrayBlockingQueue<Runnable>(8), task -> {
                Thread thread = new Thread(task, "game-browser-client");
                thread.setDaemon(true);
                return thread;
            });

    static synchronized Uri open(Context context) throws IOException {
        if (instance == null) instance = new OfflineGame(context.getApplicationContext());
        return Uri.parse("http://127.0.0.1:" + instance.socket.getLocalPort() + instance.prefix + "start");
    }

    private OfflineGame(Context context) throws IOException {
        this.context = context;
        SharedPreferences settings = context.getSharedPreferences("offline_browser", Context.MODE_PRIVATE);
        String key = settings.getString("path", null);
        if (key == null) {
            byte[] random = new byte[24];
            new SecureRandom().nextBytes(random);
            key = Base64.encodeToString(random, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        }
        prefix = "/" + key + "/";
        socket = new ServerSocket();
        try {
            // Retain the origin on every launch so the browser can reopen its own saves.
            socket.setReuseAddress(true);
            socket.bind(new InetSocketAddress(InetAddress.getByAddress(new byte[]{127, 0, 0, 1}),
                    settings.getInt("port", 0)), 10);
            if (!settings.edit().putString("path", key).putInt("port", socket.getLocalPort()).commit())
                throw new IOException("Could not remember the browser address");
        } catch (IOException issue) {
            socket.close();
            throw issue;
        }
        Thread listener = new Thread(this::accept, "game-browser-loopback");
        listener.setDaemon(true);
        listener.start();
    }

    private void accept() {
        while (!socket.isClosed()) {
            try {
                Socket incoming = socket.accept();
                try {
                    clients.execute(() -> respond(incoming));
                } catch (RejectedExecutionException busy) {
                    incoming.close();
                }
            } catch (IOException closed) {
                break;
            }
        }
    }

    static void copy(InputStream source, OutputStream sink) throws IOException {
        byte[] buf = new byte[16384];
        int amount;
        while ((amount = source.read(buf)) != -1) sink.write(buf, 0, amount);
    }

    private void respond(Socket incoming) {
        try (Socket connection = incoming;
             InputStream in = new BufferedInputStream(connection.getInputStream());
             OutputStream out = new BufferedOutputStream(connection.getOutputStream())) {
            connection.setSoTimeout(3500);
            ByteArrayOutputStream buffer = new ByteArrayOutputStream(768);
            int end = 0;
            for (int i = 0; i < 8192 && end != 0x0d0a0d0a; i++) {
                int b = in.read(); if (b < 0) return;
                buffer.write(b); end = (end << 8) | b;
            }
            if (end != 0x0d0a0d0a) return;
            String[] lines = buffer.toString("US-ASCII").split("\\r\\n");
            String[] request = lines[0].split(" ", -1);
            String expectedHost = "127.0.0.1:" + socket.getLocalPort();
            int hosts = 0;
            for (int i = 1; i < lines.length; i++) {
                int colon = lines[i].indexOf(':');
                if (colon > 0 && lines[i].substring(0, colon).equalsIgnoreCase("Host")) {
                    hosts++;
                    if (!lines[i].substring(colon + 1).trim().equals(expectedHost)) return;
                }
            }
            if (hosts != 1 || request.length != 3 || !request[2].startsWith("HTTP/1.") ||
                    !("GET".equals(request[0]) || "HEAD".equals(request[0]))) return;
            String path = request[1];
            boolean game = path.equals(prefix + "index.html");
            boolean start = path.equals(prefix + "start");
            boolean worker = path.equals(prefix + "offline.js");
            if (!game && !start && !worker) {
                send(out, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            } else {
                send(out, "HTTP/1.1 200 OK\r\nContent-Type: " +
                        (worker ? "application/javascript" : "text/html") +
                        "; charset=utf-8\r\nCache-Control: no-cache\r\nReferrer-Policy: no-referrer\r\n" +
                        "X-Content-Type-Options: nosniff\r\nContent-Security-Policy: frame-ancestors 'none'\r\n" +
                        "Connection: close\r\n\r\n");
                if ("GET".equals(request[0])) {
                    if (game) try (InputStream html = context.getAssets().open("index.html")) { copy(html, out); }
                    else send(out, start ? START : WORKER);
                }
            }
            out.flush();
        } catch (IOException ignored) { /* May be a speculative connection or an abandoned request. */ }
    }

    private static void send(OutputStream out, String value) throws IOException {
        out.write(value.getBytes(StandardCharsets.UTF_8));
    }

    private static final String START = "<!doctype html><html lang=en><meta charset=utf-8>" +
            "<meta name=viewport content='width=device-width, initial-scale=1'><title>Penguin Paths</title>" +
            "<style>html{color-scheme:dark;background:#103e45;color:white;font:18px system-ui}" +
            "body{margin:12vh 8vw}a{color:inherit}</style><p>Opening Penguin Paths…</p>" +
            "<a href='index.html'>Play now</a><script>function play(){location.replace('index.html')}" +
            "if('serviceWorker' in navigator){setTimeout(play,4500);" +
            "navigator.serviceWorker.register('offline.js',{updateViaCache:'none'}).then(function(r){" +
            "r.update().catch(function(){});return navigator.serviceWorker.ready}).then(play,play)}else{play()}</script></html>";

    // Caching the exact APK payload keeps reloads working when Android reclaims the app's process.
    private static final String WORKER =
            "const cacheName='pp-offline-'+location.pathname.split('/')[1]+'-'+ '" + BuildInfo.DIGEST + "';" +
            "const index=new URL('index.html',self.registration.scope).href;" +
            "self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>" +
            "c.add(new Request(index,{cache:'reload'}))).then(()=>self.skipWaiting())));" +
            "self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(" +
            "keys.filter(k=>k.startsWith('pp-offline-'+location.pathname.split('/')[1]+'-')&&k!==cacheName)" +
            ".map(k=>caches.delete(k)))).then(()=>self.clients.claim())));" +
            "self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&e.request.url===index)" +
            "e.respondWith(fetch(e.request).then(r=>{if(!r.ok)throw Error();return r})" +
            ".catch(()=>caches.open(cacheName).then(c=>c.match(index))))});";
}
