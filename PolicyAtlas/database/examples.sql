-- Run these read-only queries with H2 after stopping the Java server.
SELECT * FROM town_run ORDER BY run_id DESC;
SELECT * FROM policy_change ORDER BY run_id, effective_day;
SELECT * FROM daily_metric WHERE sim_day = 56 ORDER BY run_id, scenario;
SELECT sim_day, description FROM resident_event
WHERE run_id = 1 AND resident_id = 1739 ORDER BY sim_day, ordinal;
