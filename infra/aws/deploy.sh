#!/usr/bin/env bash
# Deploy/update the stockwise-bot stack. Prereqs: SSM SecureStrings under /stockwise/bot/
# (TELEGRAM_BOT_TOKEN, SESSION_SECRET, JWT_SECRET, BRAVE_API_KEY [+ FMP_API_KEY, OLLAMA_API_KEY if enabled])
# and ACM cert for stockwise-bot.cerebrum-dev.com ISSUED.
set -euo pipefail
IMAGE_TAG="${IMAGE_TAG:?git sha of the pushed image}"
aws cloudformation deploy --stack-name stockwise-bot-prod \
  --template-file "$(dirname "$0")/stockwise-bot-service.yaml" \
  --capabilities CAPABILITY_NAMED_IAM --tags app=stockwise-bot --parameter-overrides \
  ImageUri=059020085816.dkr.ecr.us-west-2.amazonaws.com/stockwise-bot:${IMAGE_TAG} \
  VpcId=vpc-070b35b8714697578 \
  SubnetIds=subnet-0f91e3328a6eb4e1b,subnet-0b5ab0e09379e15f6,subnet-04f4681bfb489f804,subnet-0ede1e6a2fc26bfc7 \
  AlbSecurityGroupId=sg-06816171386995249 \
  HttpsListenerArn=arn:aws:elasticloadbalancing:us-west-2:059020085816:listener/app/cerebrum/4379157c2c0f26fa/871ff7c53ba8955a \
  HttpListenerArn=arn:aws:elasticloadbalancing:us-west-2:059020085816:listener/app/cerebrum/4379157c2c0f26fa/47988875056c20cf \
  HttpsRulePriority=60 HttpRulePriority=8 \
  CertificateArn=arn:aws:acm:us-west-2:059020085816:certificate/707464db-7da9-4c72-9d3c-b65469aa07e5 \
  EnableFmp="${ENABLE_FMP:-false}" EnableOllama="${ENABLE_OLLAMA:-false}" EnableOpenRouter="${ENABLE_OPENROUTER:-false}" \
  AdminTelegramIds="${ADMIN_TELEGRAM_IDS:-}" DesiredCount=1
