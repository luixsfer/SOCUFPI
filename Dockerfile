FROM node:24-bookworm-slim
WORKDIR /app
RUN mkdir -p /data && chown node:node /data
COPY --chown=node:node package.json server.mjs sigaa.mjs cursos.json docentes.json ./
COPY --chown=node:node public ./public
ENV NODE_ENV=production DATA_DIR=/data PORT=3000
USER node
VOLUME ["/data"]
EXPOSE 3000
CMD ["node","server.mjs"]
