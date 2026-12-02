#!/bin/sh
set -e
SRC="${PLATFORM_DIR:-../awx-platform}/prisma/schema.prisma"
cp "$SRC" prisma/schema.prisma
npx prisma generate
