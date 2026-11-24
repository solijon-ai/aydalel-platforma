FROM postgres:18-alpine
RUN apk add --no-cache openssl bash
COPY backup.sh restore_test.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore_test.sh
ENTRYPOINT []
CMD ["backup.sh"]
