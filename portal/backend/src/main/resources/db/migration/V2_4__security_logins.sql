-- logins for the monitoring (ADR 0032), one row per known or unknown device, failed logins one per day and address
-- times are UTC

CREATE TABLE security_login (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    -- sha256: of the device cookie (portal) or of what identifies the entry (nextcloud, failed logins)
    fingerprint  CHAR(64)     NOT NULL,
    service      VARCHAR(20)  NOT NULL,
    result       VARCHAR(10)  NOT NULL,
    user_id      VARCHAR(120),
    account      VARCHAR(120) NOT NULL,
    ip           VARCHAR(45)  NOT NULL,
    user_agent   VARCHAR(250) NOT NULL,
    first_seen   DATETIME     NOT NULL,
    last_seen    DATETIME     NOT NULL,
    attempts     INT          NOT NULL,
    confirmed    BOOLEAN      NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_security_login_fingerprint UNIQUE (fingerprint)
);
