type Plant = { name: string; everyDays: number; daysSince: number };

function isDue(plant: Plant): boolean {
  return plant.daysSince >= plant.everyDays;
}

function thirstyPlants(plants: Plant[]): string[] {
  return plants.filter(isDue).map((plant) => plant.name);
}
