def is_due(plant):
    # Your code here.
    return False


def thirsty_plants(plants):
    return [plant["name"] for plant in plants if is_due(plant)]


print(thirsty_plants([{"name": "Fern", "everyDays": 3, "daysSince": 4}]))
