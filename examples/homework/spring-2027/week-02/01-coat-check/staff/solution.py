def hand_back(checked, line):
    rack = {}
    for item in checked:
        rack[item["ticket"]] = item["coat"]

    return [rack.get(ticket) for ticket in line]
