package homelab.security;

/**
 * Whether a source could be checked. Without it a broken check would look like "nothing found".
 */
public record SourceState(String id, State state) {

    public enum State {
        OK,
        FAIL,
        OFF
    }
}
