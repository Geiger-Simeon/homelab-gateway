package homelab.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * Recognizes a Nextcloud client without a cookie: the browser without its version numbers plus the network.
 */
final class ClientFingerprint {

    private ClientFingerprint() {
    }

    /**
     * An update of the browser must not turn it into an unknown device.
     */
    static String family(final String userAgent) {
        return userAgent.replaceAll("[0-9][0-9._]*", "");
    }

    /**
     * /24 for IPv4 and /48 for IPv6, the provider changes the rest of a home address now and then.
     * The input comes out of a log and is an address literal, never a name.
     */
    static String network(final String ip) {
        if (!ip.contains(":")) {
            return ip.substring(0, ip.lastIndexOf('.') + 1);
        }
        final String[] halves = ip.split("::", 2);
        final StringBuilder prefix = new StringBuilder();
        final String[] head = halves[0].isEmpty() ? new String[0] : halves[0].split(":");
        for (int i = 0; i < 3; i++) {
            prefix.append(i < head.length ? Integer.toHexString(Integer.parseInt(head[i], 16)) : "0").append(':');
        }
        return prefix.toString();
    }

    /**
     * The sync apps change networks all the time on the phone, for them the app alone has to do.
     */
    static boolean syncApp(final String userAgent) {
        return userAgent.contains("Nextcloud-") || userAgent.contains("mirall/");
    }

    static String sha256(final String... parts) {
        try {
            final byte[] hash = MessageDigest.getInstance("SHA-256")
                    .digest(String.join("\n", parts).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (final NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
