

## To rework

Validate Catalogs are synchronized. The following image is the table list from AWS Glue Catalog: `tx_dim_enriched_tx` and `txp_fct_hourly_tx_metrics` are the two Iceberg tables:

    ![](./images/glue-tableflow-tables.png)

    `lkc-dn690o` is the databae name which maps to the Kafka Cluster id.

1. Query the tables in Athena
    ![](./images/icebergs/iceberg_enriched_tx.png)

    and the aggregation

    ![](./images/icebergs/iceberg-tx-metrics.png)