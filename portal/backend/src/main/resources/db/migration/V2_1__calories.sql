-- calorie counter: foods (BLS import and own foods), diary entries, saved meals, goals

create table cal_food (
    id            bigint       not null auto_increment primary key,
    source        varchar(8)   not null,
    -- BLS code for imported foods, null for own ones
    code          varchar(16),
    -- entra object id, only set for own foods
    owner         varchar(64),
    name          varchar(200) not null,
    barcode       varchar(14),
    -- per 100 g
    kcal          double,
    protein       double,
    fat           double,
    carbs         double,
    sugar         double,
    fiber         double,
    salt          double,
    saturated_fat double,
    deleted       boolean      not null default false,
    constraint uq_cal_food_code unique (source, code)
);

create index ix_cal_food_owner on cal_food (owner);

create table cal_entry (
    id            bigint       not null auto_increment primary key,
    owner         varchar(64)  not null,
    entry_date    date         not null,
    meal          varchar(10)  not null,
    kind          varchar(8)   not null,
    -- food id or recipe id
    ref           varchar(64)  not null,
    name          varchar(200) not null,
    amount        double       not null,
    unit          varchar(8)   not null,
    -- snapshot per unit (100 g or 1 portion), so later changes to foods or recipes don't rewrite the past
    kcal          double,
    protein       double,
    fat           double,
    carbs         double,
    sugar         double,
    fiber         double,
    salt          double,
    saturated_fat double,
    created_at    timestamp(6) not null
);

create index ix_cal_entry_owner_day on cal_entry (owner, entry_date);

create table cal_template (
    id    bigint       not null auto_increment primary key,
    owner varchar(64)  not null,
    name  varchar(60)  not null
);

create index ix_cal_template_owner on cal_template (owner);

create table cal_template_item (
    template_id   bigint       not null,
    item_order    int          not null,
    kind          varchar(8)   not null,
    ref           varchar(64)  not null,
    name          varchar(200) not null,
    amount        double       not null,
    unit          varchar(8)   not null,
    kcal          double,
    protein       double,
    fat           double,
    carbs         double,
    sugar         double,
    fiber         double,
    salt          double,
    saturated_fat double,
    primary key (template_id, item_order),
    constraint fk_cal_template_item foreign key (template_id) references cal_template (id) on delete cascade
);

create table cal_goals (
    owner   varchar(64) not null primary key,
    kcal    int,
    protein int,
    fat     int,
    carbs   int
);

-- one row per imported data set, the checksum skips unchanged files on start
create table cal_import (
    source      varchar(8)   not null primary key,
    checksum    varchar(64)  not null,
    food_count  int          not null,
    imported_at timestamp(6) not null
);
