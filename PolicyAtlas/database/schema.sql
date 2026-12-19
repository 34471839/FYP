CREATE TABLE IF NOT EXISTS town_run (
  run_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id BIGINT REFERENCES town_run(run_id),
  seed INT NOT NULL,
  last_day INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS policy_change (
  run_id BIGINT REFERENCES town_run(run_id),
  effective_day INT NOT NULL,
  voucher INT NOT NULL CHECK(voucher BETWEEN 0 AND 35),
  slots INT NOT NULL CHECK(slots BETWEEN 20 AND 150),
  PRIMARY KEY(run_id,effective_day)
);
CREATE TABLE IF NOT EXISTS daily_metric (
  run_id BIGINT REFERENCES town_run(run_id),
  sim_day INT NOT NULL,
  scenario VARCHAR(10) NOT NULL,
  waiting INT NOT NULL,
  visits INT NOT NULL,
  deaths INT NOT NULL,
  burials INT NOT NULL,
  subsidy_rm INT NOT NULL,
  personal_rm INT NOT NULL,
  PRIMARY KEY(run_id,sim_day,scenario)
);
CREATE TABLE IF NOT EXISTS resident_event (
  run_id BIGINT REFERENCES town_run(run_id),
  resident_id INT NOT NULL,
  sim_day INT NOT NULL,
  ordinal INT NOT NULL,
  description VARCHAR(180) NOT NULL,
  PRIMARY KEY(run_id,resident_id,sim_day,ordinal)
);
