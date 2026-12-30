# Data Analytics Academy 🎓

Data Analytics Academy is a comprehensive, open-source full-stack platform designed to teach data analytics concepts—such as SQL, Python, Excel, data modeling, and business intelligence—through interactive courses, gamified mechanics, spaced repetition (SRS), and an AI-powered tutor.

---

## 🚀 Features

*   **Custom Curriculum & Topics**: Modules covering SQL, Python, Data Modeling, Excel, Data Visualization, and Git.
*   **SQL Playground**: Run live queries directly inside the browser against pre-loaded SQLite datasets.
*   **Python Playground**: Execute Python scripts in-browser for interactive learning.
*   **Spaced Repetition System (SRS)**: Powered by the SuperMemo-2 (SM-2) algorithm to optimize review times for vocabulary and concepts.
*   **Gamified Learning**: Level up, earn experience points (XP), keep daily streaks alive, and unlock badges as you complete topics and quizzes.
*   **Adaptive quiz coach** gives immediate feedback, optional practice and scheduled skill reviews. Set `COACH_ENABLED=true` to enable it. See [setup, privacy and testing](DEPLOY.md).
*   **AI Tutor**: Integration with local LLM hosts via Ollama (configured with `qwen3-coder` by default) to assist you with difficult topics.
*   **Progress Dashboard**: Git-style contribution heatmap and progress analytics to monitor your learning.

---

## Adaptive quiz coach

[Desktop preview](docs/coach-desktop.png) · [Mobile preview](docs/coach-mobile.png) · [Setup and release checks](DEPLOY.md)

With coaching enabled, open **Data Visualization → Quiz** and choose a pie chart for the monthly trend. The coach offers immediate feedback and follow-up practice. A signed-in learner can verify the skill with an independent question and see the next review under **Review (SRS)**.

The eight built-in courses include 45 skills with practice examples. Of these, 22 have additional assessment questions with separate answer checks. The remaining skills and custom quizzes support practice without awarding mastery. AI-generated questions can change the difficulty of practice but never certify a skill.

## 🛠️ Technology Stack

### Frontend Client
*   **Framework**: React 18
*   **Routing**: React Router DOM (v6)
*   **Build Tool**: Vite
*   **Styling**: Vanilla CSS (including Theme Toggle: Light, Dark, System)

### Backend Server
*   **Framework**: Node.js & Express
*   **Database**: PostgreSQL for learner data and SQLite for the SQL exercise sandbox
*   **Authentication**: JSON Web Tokens (JWT) & bcryptjs
*   **AI Integration**: Ollama API Client

---

## 📂 Project Structure

```text
├── client/                 # React Frontend Application
│   ├── src/
│   │   ├── components/     # Contexts, Playgrounds, Tutor, and Quizzes
│   │   ├── pages/          # Dashboard, SRS Review, Topic Views, etc.
│   │   ├── data/           # Course item definitions & static resources
│   │   └── main.jsx
│   └── vite.config.js
│
├── server/                 # Express Backend API
│   ├── content/            # Lessons & Badge definition models
│   ├── routes/             # API routes (auth, reviews, SQL validation)
│   ├── services/           # Spaced repetition, tutor, and achievements logic
│   ├── test/               # Server testing suite
│   ├── db.js               # Database schema initialization
│   └── index.js            # Express app entrypoint
│
├── Dockerfile              # Docker deployment configuration
└── render.yaml             # Render blueprint configuration
```

---

## ⚙️ Getting Started

### Prerequisites
*   Node.js (v22 or higher)
*   npm (v9 or higher)
*   *(Optional)* [Ollama](https://ollama.com/) running locally for the AI tutor

### Installation & Run

1.  **Clone the repository**:
    ```bash
    git clone https://github.com/Saikushal185/data-analytics-academy.git
    cd data-analytics-academy
    ```

2.  **Install dependencies**:
    ```bash
    npm install
    ```
    *(This runs a postinstall script that installs dependencies in both client and server subdirectories)*

3.  **Connect PostgreSQL**

    Set `DATABASE_URL` to a dedicated database. Set `COACH_ENABLED=true` for coaching. See [deployment and isolated tests](DEPLOY.md).

4.  **Start development server**:
    ```bash
    npm run dev
    ```
    This launches both the Express server (port `3001`) and the Vite React client (port `5173`) concurrently.

---

### Run the academy with local AI

Start PostgreSQL and [Ollama](https://ollama.com/download/windows). Set `DATABASE_URL` and a private, stable `JWT_SECRET` in the repository root's ignored `.env.local`. Use Node 22.9 or newer.

```sh
ollama pull qwen3:4b-instruct-2507-q4_K_M
npm run build
npm run start:local-ai
```

Open [the academy](http://127.0.0.1:3920/). This command enables the journey and the coach. It uses one installed model for tutor chat, practice and custom courses. It excludes cloud provider keys from the app process. Set `OLLAMA_MODEL` to switch to another installed local model. The ordinary server and deployment commands keep their own configuration.

If you want this command to also start local services, set `LOCAL_OLLAMA_BIN` to the Ollama executable. Set both `LOCAL_PG_BIN` and `LOCAL_PG_DATA` to the PostgreSQL bin directory and the existing preview cluster directory for a loopback database with an explicit port. No new cluster is created.

- Open **AI tutor** and ask a question about a lesson.
- Answer a [quiz question](http://127.0.0.1:3920/topic/dataviz#quiz) and choose **Generate practice** or **Try AI practice**. Questions must pass a second model check and cannot certify mastery.
- Sign in to try **Edit plan → Rebalance plan** or **Courses → + Generate**. A course can take a few minutes. Review generated material for accuracy.

The preview warms the model in the background and keeps it loaded for 15 minutes after use. The first response can be slower after startup or an idle period. Quiz navigation remains available while the coach works.

## 🐳 Docker Deployment

To build and run the application locally using Docker:

```bash
# Build the image
docker build -t daa .

# Run the container
docker run -p 3001:3001 -e JWT_SECRET -e DATABASE_URL -e COACH_ENABLED daa
```

---

## 📝 Environment Variables

The server behaves based on the following environment variables:

| Variable | Description | Default |
|---|---|---|
| `PORT` | The port the Express API listens on | `3001` |
| `JWT_SECRET` | Secret token to sign auth tokens | (Development secret) |
| `DATABASE_URL` | PostgreSQL connection string | Local database named `daa` |
| `COACH_ENABLED` | Enable adaptive coaching | false |
| `COACH_CLOUD` | Set to `off` to block coach cloud requests | Configured providers only |
| `OLLAMA_URL` | Base URL of local Ollama instance | `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | Tutor and adaptive coach model | `qwen3-coder:latest` on the ordinary server |
| `OLLAMA_TRACK_MODEL` | Local course generator model | `OLLAMA_MODEL` |
| `GEMINI_API_KEY` | Gemini key for deployed track generation fallback | unset |
| `GEMINI_MODEL` | Gemini model for track generation | `gemini-2.0-flash` |
| `GROK_API_KEY` / `XAI_API_KEY` | Grok/xAI key for final track generation fallback | unset |
| `GROK_MODEL` | Grok model for track generation | `grok-4` |
