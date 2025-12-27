FROM node:18
RUN apt-get update && apt-get install -y ffmpeg imagemagick webp
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
CMD ["node", "index.js"]
