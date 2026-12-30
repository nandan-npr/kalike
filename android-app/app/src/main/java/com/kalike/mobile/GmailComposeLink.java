package com.kalike.mobile;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

/** Parses only KALIKE's Gmail web-compose links for native Android handoff. */
public final class GmailComposeLink {
    private static final Pattern EMAIL_PATTERN =
        Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private GmailComposeLink() {}

    public static Draft parse(String rawUrl) {
        try {
            URI uri = new URI(rawUrl);
            if (!"https".equalsIgnoreCase(uri.getScheme())
                || !"mail.google.com".equalsIgnoreCase(uri.getHost())
                || (uri.getPort() != -1 && uri.getPort() != 443)) {
                return null;
            }

            Map<String, String> query = parseQuery(uri.getRawQuery());
            if (!"cm".equals(query.get("view"))) {
                return null;
            }

            String recipient = query.getOrDefault("to", "").trim();
            String subject = query.getOrDefault("su", "");
            String body = query.getOrDefault("body", "");

            if (!EMAIL_PATTERN.matcher(recipient).matches()
                || subject.isEmpty()
                || subject.length() > 300
                || body.isEmpty()
                || body.length() > 12000) {
                return null;
            }

            return new Draft(recipient, subject, body);
        } catch (Exception exception) {
            return null;
        }
    }

    private static Map<String, String> parseQuery(String rawQuery) {
        Map<String, String> values = new HashMap<>();
        if (rawQuery == null || rawQuery.isEmpty()) {
            return values;
        }

        for (String pair : rawQuery.split("&")) {
            int separator = pair.indexOf('=');
            String key = separator < 0 ? pair : pair.substring(0, separator);
            String value = separator < 0 ? "" : pair.substring(separator + 1);
            values.put(decode(key), decode(value));
        }
        return values;
    }

    private static String decode(String value) {
        return URLDecoder.decode(value, StandardCharsets.UTF_8);
    }

    public static final class Draft {
        public final String recipient;
        public final String subject;
        public final String body;

        private Draft(String recipient, String subject, String body) {
            this.recipient = recipient;
            this.subject = subject;
            this.body = body;
        }
    }
}
