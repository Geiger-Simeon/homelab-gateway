-- shopping list and kcal filters per user (owner = entra object id), one photo per recipe

CREATE TABLE recipe_photo (
    recipe_id    BIGINT      NOT NULL,
    content_type VARCHAR(30) NOT NULL,
    data         LONGBLOB    NOT NULL,
    PRIMARY KEY (recipe_id),
    CONSTRAINT fk_recipe_photo_recipe FOREIGN KEY (recipe_id) REFERENCES recipe (id) ON DELETE CASCADE
);

CREATE TABLE shopping_item (
    id            BIGINT         NOT NULL AUTO_INCREMENT,
    owner         VARCHAR(64)    NOT NULL,
    name          VARCHAR(120)   NOT NULL,
    unit          VARCHAR(20),
    amount        DECIMAL(10, 2),
    amount_max    DECIMAL(10, 2),
    shop_category VARCHAR(20),
    done          BOOLEAN        NOT NULL,
    PRIMARY KEY (id)
);
CREATE INDEX ix_shopping_item_owner ON shopping_item (owner);

-- which recipes went into the list, only shown above it
CREATE TABLE shopping_source (
    id       BIGINT       NOT NULL AUTO_INCREMENT,
    owner    VARCHAR(64)  NOT NULL,
    title    VARCHAR(120) NOT NULL,
    servings INT          NOT NULL,
    PRIMARY KEY (id)
);
CREATE INDEX ix_shopping_source_owner ON shopping_source (owner);

CREATE TABLE kcal_filter (
    owner      VARCHAR(64) NOT NULL,
    sort_order INT         NOT NULL,
    name       VARCHAR(30) NOT NULL,
    kcal_min   INT,
    kcal_max   INT,
    PRIMARY KEY (owner, sort_order)
);

-- set once a user saves filters, so an empty list stays empty instead of falling back to the defaults
CREATE TABLE kcal_filter_owner (
    owner VARCHAR(64) NOT NULL,
    PRIMARY KEY (owner)
);
