-- recipe book, runs on MariaDB (Pi) and H2 in MariaDB mode (dev profile, tests)

CREATE TABLE recipe (
    id                  BIGINT       NOT NULL AUTO_INCREMENT,
    version             BIGINT       NOT NULL,
    title               VARCHAR(120) NOT NULL,
    category            VARCHAR(20)  NOT NULL,
    servings            INT          NOT NULL,
    duration_minutes    INT,
    kcal_per_serving    INT,
    protein_per_serving INT,
    fat_per_serving     INT,
    carbs_per_serving   INT,
    photo_version       INT,
    PRIMARY KEY (id)
);

CREATE TABLE recipe_tag (
    recipe_id BIGINT      NOT NULL,
    tag       VARCHAR(20) NOT NULL,
    PRIMARY KEY (recipe_id, tag),
    CONSTRAINT fk_recipe_tag_recipe FOREIGN KEY (recipe_id) REFERENCES recipe (id) ON DELETE CASCADE
);

CREATE TABLE recipe_ingredient (
    recipe_id  BIGINT        NOT NULL,
    sort_order INT           NOT NULL,
    group_name VARCHAR(60),
    amount     DECIMAL(10, 2),
    amount_max DECIMAL(10, 2),
    unit       VARCHAR(20),
    name       VARCHAR(120)  NOT NULL,
    note       VARCHAR(120),
    scalable   BOOLEAN       NOT NULL,
    pantry     BOOLEAN       NOT NULL,
    shop_category VARCHAR(20),
    PRIMARY KEY (recipe_id, sort_order),
    CONSTRAINT fk_recipe_ingredient_recipe FOREIGN KEY (recipe_id) REFERENCES recipe (id) ON DELETE CASCADE
);

CREATE TABLE recipe_step (
    recipe_id   BIGINT        NOT NULL,
    sort_order  INT           NOT NULL,
    instruction VARCHAR(1000) NOT NULL,
    PRIMARY KEY (recipe_id, sort_order),
    CONSTRAINT fk_recipe_step_recipe FOREIGN KEY (recipe_id) REFERENCES recipe (id) ON DELETE CASCADE
);

CREATE TABLE recipe_note (
    recipe_id  BIGINT       NOT NULL,
    sort_order INT          NOT NULL,
    note       VARCHAR(500) NOT NULL,
    PRIMARY KEY (recipe_id, sort_order),
    CONSTRAINT fk_recipe_note_recipe FOREIGN KEY (recipe_id) REFERENCES recipe (id) ON DELETE CASCADE
);
