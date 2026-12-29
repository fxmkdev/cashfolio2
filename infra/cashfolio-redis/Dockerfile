FROM redis:8.12.2@sha256:1a83f8503a70bf0197c8a1dbf96a12ade5954714e9170955cc6e9159431b7a71

COPY infra/cashfolio-redis/redis.conf /etc/redis/redis.conf

COPY infra/cashfolio-redis/entrypoint.sh /usr/local/bin/entrypoint.sh

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
