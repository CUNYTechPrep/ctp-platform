def is_due(plant):
    return plant["daysSince"] >= plant["everyDays"]


def thirsty_plants(plants):
    return [plant["name"] for plant in plants if is_due(plant)]
