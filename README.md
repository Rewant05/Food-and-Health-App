# NutriFit AI Ultra

A hackathon-ready Food & Health Intelligence web app built for Google Cloud Run.

## Major Features

- Gemini-powered AI meal planner with safe local fallback
- AI Coach chatbot with profile-aware nutrition guidance
- Meal Lens for pasted food-label or meal-text analysis
- Animated Pixel Food Lab where particles form and dismantle food icons
- Pantry AI that turns available ingredients into meal ideas and grocery gaps
- Recipe Generator with macros, plating idea and healthy swaps
- Compare Two Meals decision engine
- Food Health Score model
- Lifestyle Risk Predictor and Habit Missions
- Weekly Smart Menu generator
- Google Places healthy-food discovery
- Responsive futuristic UI, glassmorphism, animated canvas background
- Security middleware: Helmet, rate limiting, CORS, input sanitization
- Accessibility: labels, semantic sections, skip link, reduced-motion support
- Automated backend tests

## Run Locally

```bash
npm install
npm start
```

Open:

```txt
http://localhost:8080
```

Do not use VS Code Live Server for the full app because the frontend calls backend APIs.

## Environment Variables

Create `.env`:

```env
PORT=8080
GEMINI_API_KEY=YOUR_GEMINI_KEY
GOOGLE_MAPS_API_KEY=YOUR_GOOGLE_MAPS_KEY
CORS_ORIGIN=*
```

Without keys, the app still works using local rule-based fallback logic.

## Test

```bash
npm test
```

Expected: 9 tests passing.

## Deploy to Cloud Run

```bash
gcloud run deploy nutrifit-ai-ultra \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=YOUR_GEMINI_KEY,GOOGLE_MAPS_API_KEY=YOUR_MAPS_KEY
```

## Hackathon Update Description

NutriFit AI Ultra is an AI/ML powered Food & Health Intelligence app. The upgraded deployed version includes a personalized health twin dashboard, Gemini-based meal planning, AI nutrition coach, Meal Lens food-label analysis, animated Pixel Food Lab, Pantry AI, AI recipe generation, meal comparison engine, food health scoring, lifestyle risk prediction, habit missions, weekly smart menu generation and Google Places healthy-food discovery. The product also includes a futuristic responsive interface, canvas animations, dropdown-driven controls, secure backend middleware, rate limiting, input sanitization, accessibility improvements, tests and Google Cloud Run deployment support.
