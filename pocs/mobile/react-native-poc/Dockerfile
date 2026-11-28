# Builds the APK with Docker only:
#   docker build --platform linux/amd64 --output type=local,dest=out .
FROM node:24-bookworm-slim AS node

FROM ghcr.io/cirruslabs/android-sdk:36 AS build
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx expo prebuild --platform android --no-install \
 && cd android && ./gradlew --no-daemon assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64

FROM scratch
COPY --from=build /app/android/app/build/outputs/apk/release/app-release.apk /area-react-native-poc.apk
