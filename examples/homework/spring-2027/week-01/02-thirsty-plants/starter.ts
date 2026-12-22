type Plant = { name: string; everyDays: number; daysSince: number };

function isDue(plant: Plant): boolean {
  // Your code here.
  return false;
}

function thirstyPlants(plants: Plant[]): string[] {
  return plants.filter(isDue).map((plant) => plant.name);
}

console.log(thirstyPlants([{ name: "Fern", everyDays: 3, daysSince: 4 }]));
