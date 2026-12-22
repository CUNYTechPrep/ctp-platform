def hand_back(checked, line):
    rack = {}
    # Your code here: put every coat on the rack.

    return [rack.get(ticket) for ticket in line]


print(hand_back([{"ticket": 7, "coat": "red parka"}], [7]))
