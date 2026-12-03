create table error_log (
  error_timestamp TIMESTAMP_LTZ(3) NOT NULL,
  error_code INT NOT NULL,
  error_reason STRING NOT NULL,
  error_message STRING NOT NULL,
  error_details MAP<STRING, STRING> NOT NULL,
  processor STRING NOT NULL,
  statement_name STRING,
  affected_type STRING NOT NULL,
  affected_catalog STRING,
  affected_database STRING,
  affected_name STRING,
  source_record ROW<`topic` STRING, `partition` INT, `offset` BIGINT, `timestamp` TIMESTAMP_LTZ(3), `timestamp_type` STRING, `headers` MAP<STRING, BYTES>, `key` BYTES, `value` BYTES>
) WITH (
    'changelog.mode': 'append'
)