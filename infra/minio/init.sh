#!/bin/sh
# Bucket'ni yaratadi va faqat tenants/*/public/ ostidagi fayllarni ommaviy o'qishga ochadi.
# Qolgan hammasi (shartnoma, hujjat, yozuvlar) yopiq — ular API orqali beriladi.
set -eu
mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
mc mb --ignore-existing "local/$S3_BUCKET"
cat > /tmp/public-read.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {"AWS": ["*"]},
    "Action": ["s3:GetObject"],
    "Resource": ["arn:aws:s3:::$S3_BUCKET/tenants/*/public/*"]
  }]
}
EOF
mc anonymous set-json /tmp/public-read.json "local/$S3_BUCKET"
echo "MinIO tayyor: $S3_BUCKET (faqat tenants/*/public/ ommaviy)"
