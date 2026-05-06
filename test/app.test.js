const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { app, calculateHealthProfile, scoreFood, predictRisk } = require('../server');

test('health profile returns valid BMI, calories and wellness index', () => {
  const profile = calculateHealthProfile({ age: 21, height: 170, weight: 65, activity: 'moderate', goal: 'maintain' });
  assert.equal(profile.bmi, 22.5);
  assert.ok(profile.calories > 1800);
  assert.ok(profile.macros.protein > 0);
  assert.ok(profile.wellnessIndex >= 0 && profile.wellnessIndex <= 100);
});

test('food score is bounded and returns swaps', () => {
  const food = scoreFood({ foodName: 'dal salad', calories: 300, protein: 18, sugar: 3, fiber: 8, sodium: 300, saturatedFat: 2, processing: 'low' });
  assert.ok(food.score >= 0 && food.score <= 100);
  assert.ok(Array.isArray(food.swaps));
});

test('lifestyle risk is bounded', () => {
  const result = predictRisk({ age: 21, height: 170, weight: 65, sleep: 6, stress: 7, junkMeals: 5, water: 2 });
  assert.ok(result.risk >= 0 && result.risk <= 100);
  assert.ok(result.recommendations.length >= 3);
});

test('GET /api/health works', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('POST /api/meal-lens requires text', async () => {
  const res = await request(app).post('/api/meal-lens').send({});
  assert.equal(res.status, 400);
});

test('POST /api/food-score returns score', async () => {
  const res = await request(app).post('/api/food-score').send({ foodName: 'dal salad', calories: 300, protein: 18, sugar: 3, fiber: 8 });
  assert.equal(res.status, 200);
  assert.ok(res.body.score >= 0 && res.body.score <= 100);
});

test('POST /api/pantry-ai returns pantry output', async () => {
  const res = await request(app).post('/api/pantry-ai').send({ ingredients: 'rice, dal, paneer, tomato', mealType: 'lunch', timeLimit: 20 });
  assert.equal(res.status, 200);
  assert.ok(res.body.output.length > 20);
});

test('POST /api/recipe-generator returns recipe', async () => {
  const res = await request(app).post('/api/recipe-generator').send({ mainIngredient: 'tofu', goal: 'high protein', diet: 'veg' });
  assert.equal(res.status, 200);
  assert.ok(res.body.recipe.length > 20);
});

test('POST /api/compare-meals returns two options', async () => {
  const res = await request(app).post('/api/compare-meals').send({ mealA: 'burger fries coke', mealB: 'paneer bowl salad curd' });
  assert.equal(res.status, 200);
  assert.equal(res.body.options.length, 2);
});

