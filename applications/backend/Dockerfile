FROM node:24-alpine3.23 AS builder
RUN addgroup -S expense && adduser -S expense -G expense && \
    mkdir /opt/backend && \
    chown -R expense:expense /opt/backend
USER expense
WORKDIR /opt/backend
COPY package.json .
COPY *.js .
RUN npm install
CMD [ "node", "index.js" ]