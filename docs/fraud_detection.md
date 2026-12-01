# Fraud detection




## ML Scoring
 
TO REWORK

The scoring service may be exposed as a web service deployed as a container on Kubernetes or lightweight container management like AWS ECS-Fargate. Confluent Cloud Flink supports a set of [new operations to integrate to remote AI services](https://docs.confluent.io/cloud/current/flink/reference/functions/model-inference-functions.html).

> 
* Create a connection to the ECS service
    ```sql
    create connection `ml-tx-scoring-cn`  WITH (
        'type' = 'REST',
        'endpoint' = 'https://....:8080/predict',
        'token'= 'zutalors'
    );
    ```

* Create a model to specify input and ouput parameters:
    ```sql
    create model tx_scoring
    INPUT(txn_id STRING, amount  DECIMAL(10, 2), account_number STRING, merchant STRING, location STRING, tx_time TIMESTAMP(3) WITH LOCAL TIME ZONE)
    OUPUT(txn_id STRING, fraud_score DECIMAL(2,2), fraud_category STRING, risk_level STRING, inference_timestamp   TIMESTAMP(3))
    ```

