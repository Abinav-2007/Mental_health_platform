# Installation Guide - Mindloom Platform

## System Requirements

The environment requires Node.js and npm to be properly installed. If npm is not available:

### Installing Node.js and npm

#### On Arch Linux / Manjaro:
```bash
sudo pacman -S nodejs npm
```

#### On Ubuntu / Debian:
```bash
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
sudo apt-get install -y nodejs
```

#### On Fedora / RHEL:
```bash
sudo dnf install nodejs npm
```

#### Verify Installation:
```bash
node --version
npm --version
```

## Project Setup

Once Node.js and npm are installed, proceed with:

```bash
# Navigate to project directory
cd /home/tholvimaaran/Projects/Mental_health_platform

# Install all dependencies
npm install

# Copy environment template
cp .env.example .env

# Edit .env and add your API keys
# Required: OPENAI_API_KEY
nano .env

# Start Docker services (PostgreSQL + Redis)
docker-compose up -d

# Wait for database to be ready
sleep 5

# Generate Prisma client
npm run db:generate

# Push database schema
npm run db:push

# Build TypeScript
npm run build

# Run tests to verify installation
npm test

# Start development server
npm run dev
```

## Database Setup

The PostgreSQL database with pgvector extension is provided via Docker Compose.

Default credentials (change in production):
- User: mindloom
- Password: password
- Database: mindloom
- Port: 5432

## Redis Setup

Redis is provided via Docker Compose for background job processing.

Default:
- Port: 6379
- No authentication (configure in production)

## OpenAI API Key

The platform requires an OpenAI API key for:
- Context-aware chatbot responses
- Personalized check-in question generation
- Semantic embeddings for journal entries
- Weekly reflection prompts

Get your API key at: https://platform.openai.com/api-keys

Add to `.env`:
```
OPENAI_API_KEY=sk-your-key-here
```

## Running the Platform

### Development Mode
```bash
npm run dev
```

### Production Mode
```bash
npm run build
npm start
```

### Background Worker
In a separate terminal:
```bash
npm run worker
```

## Troubleshooting

### npm command not found
Ensure Node.js is installed correctly and npm is in your PATH.

### Docker connection errors
Ensure Docker daemon is running:
```bash
sudo systemctl start docker
```

### PostgreSQL connection fails
Check if the container is running:
```bash
docker-compose ps
docker-compose logs postgres
```

### Tests failing
Ensure the test database is accessible and clean:
```bash
docker-compose down -v
docker-compose up -d
npm run db:push
npm test
```

## Next Steps

After successful installation:
1. Create a user account via `/api/auth/register`
2. Grant consents via `/api/consent`
3. Create a daily check-in via `/api/checkins`
4. Start journaling via `/api/journals`
5. Chat with the AI via `/api/chat/message`

API documentation available in README.md.
