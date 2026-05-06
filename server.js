require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = process.env.PORT || 8080;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY || '';

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "https://places.googleapis.com", "https://maps.googleapis.com"]
    }
  }
}));
app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('tiny'));
app.use(rateLimit({ windowMs: 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', etag: true }));

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeText(value, max = 500) {
  return String(value || '').replace(/[<>]/g, '').trim().slice(0, max);
}

const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, athlete: 1.9 };
const GOAL_DELTA = { 'fat-loss': -450, maintain: 0, 'muscle-gain': 350, energy: 100, budget: 0 };

function calculateHealthProfile(input = {}) {
  const age = clampNumber(input.age, 10, 100, 21);
  const height = clampNumber(input.height, 90, 230, 170);
  const weight = clampNumber(input.weight, 25, 250, 65);
  const gender = input.gender === 'female' ? 'female' : 'male';
  const activity = ACTIVITY[input.activity] ? input.activity : 'moderate';
  const goal = Object.prototype.hasOwnProperty.call(GOAL_DELTA, input.goal) ? input.goal : 'maintain';

  const bmi = +(weight / ((height / 100) ** 2)).toFixed(1);
  const bmr = Math.round(10 * weight + 6.25 * height - 5 * age + (gender === 'male' ? 5 : -161));
  const calories = Math.max(1200, Math.round(bmr * ACTIVITY[activity] + GOAL_DELTA[goal]));
  const protein = Math.round(weight * (goal === 'muscle-gain' ? 2 : goal === 'fat-loss' ? 1.8 : 1.4));
  const fat = Math.round((calories * 0.25) / 9);
  const carbs = Math.max(60, Math.round((calories - protein * 4 - fat * 9) / 4));
  const waterLitres = +(Math.max(1.8, weight * 0.035 + (ACTIVITY[activity] - 1.2) * 1.2)).toFixed(1);
  const stepsGoal = activity === 'sedentary' ? 6500 : activity === 'light' ? 8000 : activity === 'moderate' ? 10000 : activity === 'active' ? 12000 : 14000;
  const status = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Healthy' : bmi < 30 ? 'Overweight' : 'Obese';
  const wellnessIndex = Math.max(35, Math.min(98, Math.round(100 - Math.abs(22 - bmi) * 4 + (ACTIVITY[activity] - 1.2) * 10)));

  return { age, height, weight, gender, activity, goal, bmi, bmr, calories, status, waterLitres, stepsGoal, wellnessIndex, macros: { protein, carbs, fat } };
}

function scoreFood(input = {}) {
  const calories = clampNumber(input.calories, 0, 2500, 300);
  const protein = clampNumber(input.protein, 0, 200, 10);
  const sugar = clampNumber(input.sugar, 0, 200, 5);
  const fiber = clampNumber(input.fiber, 0, 100, 3);
  const sodium = clampNumber(input.sodium, 0, 5000, 300);
  const saturatedFat = clampNumber(input.saturatedFat, 0, 100, 3);
  const processing = sanitizeText(input.processing || 'moderate', 40).toLowerCase();
  const proteinDensity = calories ? protein / (calories / 100) : 0;
  const fiberDensity = calories ? fiber / (calories / 100) : 0;
  let score = 56;
  score += Math.min(22, proteinDensity * 5);
  score += Math.min(18, fiberDensity * 5);
  score -= Math.min(24, sugar * 1.2);
  score -= Math.min(14, saturatedFat * 1.4);
  score -= Math.min(12, sodium / 180);
  if (calories > 750) score -= 8;
  if (processing.includes('high')) score -= 12;
  if (processing.includes('low')) score += 7;
  score = Math.round(Math.max(0, Math.min(100, score)));
  const label = score >= 80 ? 'Excellent choice' : score >= 65 ? 'Good, balanced option' : score >= 45 ? 'Okay but improve it' : 'Limit or modify';
  const swaps = [];
  if (proteinDensity < 4) swaps.push('Add dal, paneer, tofu, eggs, chicken or Greek yogurt for protein.');
  if (fiber < 5) swaps.push('Add salad, sprouts, beans, oats, millet or fruit for fiber.');
  if (sugar > 10) swaps.push('Reduce sugary sauces/drinks and choose unsweetened alternatives.');
  if (sodium > 900) swaps.push('Choose low-salt seasoning and avoid packaged sauces.');
  if (!swaps.length) swaps.push('Keep portion size consistent and pair with water or unsweetened drink.');
  return { foodName: sanitizeText(input.foodName, 80) || 'Food item', score, label, swaps, macros: { calories, protein, sugar, fiber, sodium, saturatedFat }, confidence: Math.min(94, 62 + Math.round((protein + fiber) / 2)) };
}

function predictRisk(input = {}) {
  const profile = calculateHealthProfile(input);
  const sleep = clampNumber(input.sleep, 0, 14, 7);
  const stress = clampNumber(input.stress, 1, 10, 5);
  const junkMeals = clampNumber(input.junkMeals, 0, 21, 4);
  const water = clampNumber(input.water, 0, 7, profile.waterLitres);
  const risk = Math.max(5, Math.min(95, Math.round(
    28 + Math.max(0, profile.bmi - 23) * 3.2 + Math.max(0, 7 - sleep) * 5 + stress * 3 + junkMeals * 1.8 - water * 2.2 - (profile.activity === 'active' || profile.activity === 'athlete' ? 8 : 0)
  )));
  const band = risk < 30 ? 'Low lifestyle risk' : risk < 55 ? 'Moderate lifestyle risk' : 'High improvement opportunity';
  const recommendations = [
    sleep < 7 ? 'Target 7–8 hours of sleep for recovery.' : 'Maintain your sleep routine.',
    water < profile.waterLitres ? `Increase water toward ${profile.waterLitres}L/day.` : 'Hydration looks strong.',
    junkMeals > 5 ? 'Replace 2 junk meals/week with high-protein home meals.' : 'Keep ultra-processed meals controlled.',
    stress > 6 ? 'Add 10 minutes breathing/walking after meals.' : 'Stress input looks manageable.'
  ];
  return { profile, risk, band, recommendations, model: 'Rule-based ML-style lifestyle risk estimator v2', note: 'Educational wellness estimate only, not medical diagnosis.' };
}

function localMealPlan(profile, diet = 'veg', allergies = '') {
  const nonVeg = diet === 'non-veg';
  const vegan = diet === 'vegan';
  const proteinBase = vegan ? 'tofu / chana / rajma' : nonVeg ? 'eggs / chicken / fish / dal' : 'paneer / dal / curd / tofu';
  return {
    title: `${profile.goal.replace('-', ' ')} plan around ${profile.calories} kcal`,
    meals: {
      breakfast: [`Oats or poha bowl with ${proteinBase}, fruit and seeds`],
      lunch: [`Balanced thali: roti/rice + dal + vegetables + ${proteinBase} + salad`],
      snack: ['Fruit + roasted chana / sprouts / Greek yogurt depending on diet'],
      dinner: [`Light dinner: millet/roti + vegetables + ${proteinBase}; keep oil moderate`]
    },
    tips: [
      `Protein target: ${profile.macros.protein}g/day`,
      `Hydration target: ${profile.waterLitres}L/day`,
      allergies ? `Avoid: ${sanitizeText(allergies, 120)}` : 'No allergy exclusions added',
      'Walk 10 minutes after lunch or dinner to improve consistency.'
    ]
  };
}

async function geminiText(prompt) {
  if (!GEMINI_API_KEY) return null;
  const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
  const result = await model.generateContent(prompt);
  return result.response.text();
}

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'NutriFit AI Pro', version: '2.0.0' }));

app.post('/api/profile', (req, res) => {
  res.json({ profile: calculateHealthProfile(req.body || {}) });
});

app.post('/api/meal-plan', async (req, res) => {
  try {
    const profile = calculateHealthProfile(req.body || {});
    const diet = sanitizeText(req.body.diet || 'veg', 30);
    const allergies = sanitizeText(req.body.allergies || 'none', 150);
    const prompt = `Create a practical Indian food and health plan. Return concise markdown only. Profile: ${JSON.stringify(profile)}. Diet: ${diet}. Allergies: ${allergies}. Include breakfast, lunch, snack, dinner, hydration, workout and 3 safety notes. No medical diagnosis.`;
    const planText = await geminiText(prompt);
    if (planText) return res.json({ profile, planText, aiPowered: true });
    return res.json({ profile, plan: localMealPlan(profile, diet, allergies), aiPowered: false });
  } catch (error) {
    return res.status(500).json({ error: 'Unable to generate meal plan' });
  }
});

app.post('/api/food-score', (req, res) => res.json(scoreFood(req.body || {})));

app.post('/api/lifestyle-risk', (req, res) => res.json(predictRisk(req.body || {})));

app.post('/api/meal-lens', async (req, res) => {
  try {
    const text = sanitizeText(req.body.text || '', 1000);
    if (!text) return res.status(400).json({ error: 'Meal or label text is required' });
    const prompt = `You are a nutrition assistant. Analyze this meal/ingredient label: "${text}". Give: health score out of 100, positives, concerns, 3 healthy swaps, and a one-line verdict. Keep it concise and educational. Do not provide medical diagnosis.`;
    const ai = await geminiText(prompt);
    if (ai) return res.json({ aiPowered: true, analysis: ai });
    const words = text.toLowerCase();
    const estimated = scoreFood({
      foodName: text.slice(0, 60),
      calories: words.includes('fried') || words.includes('burger') ? 650 : 380,
      protein: words.includes('paneer') || words.includes('chicken') || words.includes('dal') ? 24 : 10,
      sugar: words.includes('sugar') || words.includes('cola') ? 22 : 6,
      fiber: words.includes('salad') || words.includes('oats') || words.includes('dal') ? 8 : 3,
      sodium: words.includes('chips') || words.includes('sauce') ? 1100 : 420,
      saturatedFat: words.includes('fried') ? 9 : 3,
      processing: words.includes('packet') || words.includes('chips') ? 'high' : 'moderate'
    });
    return res.json({ aiPowered: false, analysis: `${estimated.foodName}\nScore: ${estimated.score}/100 (${estimated.label})\nSuggestions:\n- ${estimated.swaps.join('\n- ')}` });
  } catch (error) {
    return res.status(500).json({ error: 'Unable to analyze meal' });
  }
});

app.post('/api/coach', async (req, res) => {
  try {
    const message = sanitizeText(req.body.message || '', 1000);
    const profile = calculateHealthProfile(req.body.profile || {});
    if (!message) return res.status(400).json({ error: 'Message is required' });
    const prompt = `Act as a friendly food and fitness coach for a hackathon app. User profile: ${JSON.stringify(profile)}. User asks: ${message}. Give practical, safe, short guidance. Mention if medical issue needs professional consultation.`;
    const reply = await geminiText(prompt);
    if (reply) return res.json({ reply, aiPowered: true });
    return res.json({ aiPowered: false, reply: `Based on your profile, keep meals around ${profile.calories} kcal/day with about ${profile.macros.protein}g protein. For your question: "${message}", start with a balanced plate: 1/2 vegetables, 1/4 protein, 1/4 carbs, plus water. For any medical symptoms, consult a qualified professional.` });
  } catch (error) {
    return res.status(500).json({ error: 'Coach unavailable' });
  }
});

app.post('/api/weekly-plan', async (req, res) => {
  const profile = calculateHealthProfile(req.body || {});
  const diet = sanitizeText(req.body.diet || 'veg', 30);
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const protein = diet === 'non-veg' ? ['egg bhurji', 'grilled chicken', 'fish curry', 'dal'] : diet === 'vegan' ? ['tofu', 'chana', 'rajma', 'soy chunks'] : ['paneer', 'dal', 'curd', 'sprouts'];
  const plan = days.map((day, i) => ({
    day,
    breakfast: i % 2 ? 'Besan chilla + chutney' : 'Oats + fruit + seeds',
    lunch: `Rice/roti + vegetables + ${protein[i % protein.length]} + salad`,
    dinner: `Millet/roti bowl + ${protein[(i + 1) % protein.length]} + vegetables`,
    focus: i % 3 === 0 ? 'Hydration' : i % 3 === 1 ? 'Protein' : 'Steps'
  }));
  res.json({ profile, plan });
});

app.post('/api/places', async (req, res) => {
  try {
    const location = encodeURIComponent(sanitizeText(req.body.location, 120));
    const query = encodeURIComponent(sanitizeText(req.body.query || 'healthy food restaurants', 120));
    if (!location) return res.status(400).json({ error: 'Location is required' });
    if (!GOOGLE_MAPS_API_KEY) {
      return res.json({ places: [
        { name: 'Healthy Bowl Co.', rating: 4.6, address: `Sample result near ${decodeURIComponent(location)}`, mapsUrl: '#' },
        { name: 'Protein Cafe', rating: 4.4, address: 'High-protein meals, salads and smoothies', mapsUrl: '#' },
        { name: 'Fresh Thali Kitchen', rating: 4.3, address: 'Balanced Indian meals with dal, veggies and millet options', mapsUrl: '#' }
      ], fallback: true });
    }
    const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${query}%20in%20${location}&key=${GOOGLE_MAPS_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    const places = (data.results || []).slice(0, 6).map((place) => ({
      name: place.name,
      rating: place.rating || 'N/A',
      address: place.formatted_address,
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.name + ' ' + place.formatted_address)}`
    }));
    res.json({ places, fallback: false });
  } catch (error) {
    res.status(500).json({ error: 'Unable to fetch places' });
  }
});


function ingredientList(text = '') {
  return sanitizeText(text, 1000).split(/[,\n]+/).map(x => x.trim().toLowerCase()).filter(Boolean).slice(0, 30);
}

function pantryFallback(input = {}) {
  const items = ingredientList(input.ingredients || '');
  const profile = calculateHealthProfile(input.profile || input || {});
  const has = (words) => words.some(w => items.some(i => i.includes(w)));
  const protein = has(['paneer','tofu','chicken','egg','dal','chana','rajma','curd','soy']) ? 'protein base available' : 'add protein: dal/paneer/tofu/eggs/curd';
  const carb = has(['rice','roti','oats','poha','millet','bread']) ? 'carb base available' : 'add carb base: rice/roti/oats/millet';
  const veg = has(['tomato','onion','spinach','carrot','capsicum','cucumber','vegetable']) ? 'vegetable base available' : 'add vegetables for fiber';
  const quickMeal = has(['oats']) ? 'Protein oats bowl with fruit/curd' : has(['rice','dal']) ? 'Dal-rice bowl with salad and curd' : has(['paneer']) ? 'Paneer veggie wrap/bowl' : 'Sprouts/curd bowl with fruit and roasted chana';
  return `Pantry readiness: ${items.length ? Math.min(95, 35 + items.length * 6) : 25}/100\n\nBest meal idea: ${quickMeal}\n\nDetected:\n- ${protein}\n- ${carb}\n- ${veg}\n\nMissing smart additions:\n- Seasonal vegetables\n- One high-protein item\n- Fruit or curd for snack\n\nTarget fit: around ${profile.calories} kcal/day and ${profile.macros.protein}g protein/day.`;
}

function compareMealText(meal = '') {
  const m = sanitizeText(meal, 500).toLowerCase();
  const bad = ['fried','fries','burger','pizza','coke','cola','sugar','chips','cream','mayo'].reduce((n,w)=>n+(m.includes(w)?1:0),0);
  const good = ['dal','paneer','tofu','chicken','egg','salad','curd','oats','fruit','sprouts','millet','roti','vegetable','bowl'].reduce((n,w)=>n+(m.includes(w)?1:0),0);
  const score = Math.max(5, Math.min(98, 55 + good*9 - bad*11));
  const reason = score >= 70 ? 'More balanced protein/fiber signals and fewer ultra-processed signals.' : 'Higher processed/sugar/fried signals; improve with protein, salad and water.';
  return { score, reason };
}

app.post('/api/pantry-ai', async (req, res) => {
  try {
    const ingredients = sanitizeText(req.body.ingredients || '', 1000);
    if (!ingredients) return res.status(400).json({ error: 'Ingredients are required' });
    const profile = calculateHealthProfile(req.body.profile || {});
    const prompt = `You are Pantry AI in a food-health app. User profile: ${JSON.stringify(profile)}. Ingredients: ${ingredients}. Meal type: ${sanitizeText(req.body.mealType, 50)}. Time limit: ${clampNumber(req.body.timeLimit, 5, 90, 20)} minutes. Return concise output with: 2 meal ideas, missing grocery items, health score, cooking steps, and one budget tip. No medical diagnosis.`;
    const ai = await geminiText(prompt);
    if (ai) return res.json({ aiPowered: true, output: ai });
    return res.json({ aiPowered: false, output: pantryFallback(req.body || {}) });
  } catch (error) {
    return res.status(500).json({ error: 'Unable to run pantry AI' });
  }
});

app.post('/api/recipe-generator', async (req, res) => {
  try {
    const profile = calculateHealthProfile(req.body.profile || {});
    const goal = sanitizeText(req.body.goal || 'high protein', 60);
    const diet = sanitizeText(req.body.diet || 'veg', 40);
    const mainIngredient = sanitizeText(req.body.mainIngredient || 'paneer', 80);
    const prompt = `Generate one healthy ${diet} recipe using ${mainIngredient}. Goal: ${goal}. User target: ${profile.calories} kcal/day, ${profile.macros.protein}g protein/day. Include name, ingredients, 5 steps, estimated calories/protein, plating idea, and healthy swap. Keep concise.`;
    const ai = await geminiText(prompt);
    if (ai) return res.json({ aiPowered: true, recipe: ai });
    const recipe = `Recipe: ${mainIngredient} Power Bowl\n\nIngredients: ${mainIngredient}, roti/rice/millet, curd or chutney, cucumber, tomato, lemon, spices.\n\nSteps:\n1. Cook or saute ${mainIngredient} with light spices.\n2. Add a carb base in controlled portion.\n3. Add cucumber/tomato salad for fiber.\n4. Add curd/chutney for taste.\n5. Plate as 1/2 vegetables, 1/4 protein, 1/4 carbs.\n\nEstimated fit: high-protein, goal-friendly, student-budget safe.`;
    return res.json({ aiPowered: false, recipe });
  } catch (error) {
    return res.status(500).json({ error: 'Unable to generate recipe' });
  }
});

app.post('/api/compare-meals', (req, res) => {
  const mealA = sanitizeText(req.body.mealA || '', 500);
  const mealB = sanitizeText(req.body.mealB || '', 500);
  if (!mealA || !mealB) return res.status(400).json({ error: 'Both meals are required' });
  const a = compareMealText(mealA);
  const b = compareMealText(mealB);
  res.json({ options: [
    { name: 'Meal A', score: a.score, reason: a.reason, winner: a.score >= b.score },
    { name: 'Meal B', score: b.score, reason: b.reason, winner: b.score > a.score }
  ]});
});

app.post('/api/habit-missions', (req, res) => {
  const profile = calculateHealthProfile(req.body || {});
  const risk = predictRisk(req.body || {});
  const missions = [
    { title: 'Protein Anchor', action: `Hit ${Math.round(profile.macros.protein / 3)}g protein in each major meal.` },
    { title: 'Hydration Ring', action: `Drink ${profile.waterLitres}L water today; split into 5 reminders.` },
    { title: 'Glucose Shield', action: 'Walk 10 minutes after your biggest carb meal.' },
    { title: risk.risk > 55 ? 'Recovery Reset' : 'Streak Builder', action: risk.risk > 55 ? 'Sleep 30 minutes earlier tonight.' : 'Repeat your best meal choice tomorrow.' }
  ];
  res.json({ missions, profile, risk: risk.risk });
});

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

if (require.main === module) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NutriFit AI Pro running on port ${PORT}`);
  });
}

module.exports = { app, calculateHealthProfile, scoreFood, predictRisk, localMealPlan };
