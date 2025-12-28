FROM node:20

# අවශ්‍ය tools ඉන්ස්ටෝල් කිරීම
RUN apt-get update && apt-get install -y ffmpeg imagemagick webp && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm install --force
COPY . .

# Koyeb වලට අවශ්‍ය Port එක
ENV PORT=8080
EXPOSE 8080

CMD ["node", "index.js"]
