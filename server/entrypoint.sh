#!/bin/sh
# Файлы в data/ обычно скопированы от root — отдаём их пользователю node и работаем от него, а не от root.
set -e
chown -R node:node /data
chmod 700 /data
export HOME=/home/node
exec setpriv --reuid=node --regid=node --init-groups node server/index.js "$@"
