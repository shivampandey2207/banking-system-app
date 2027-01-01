import random
items1 =["rock","paper","scissors"]
items2=["rock","paper","scissors"]
i1=random.choice(items1)
i2=random.choice(items2)
print("items1:",i1)
print("items2:",i2)
if i1==i2:
    print("result:it's a tie")
elif (i1=="stone"and i2=="scissors")or\
    (i1=="paper"and i2=="stone")or\
    (i1=="scissors"and i2=="paper"):
    print("result:i1 win")
else:
    print("result:i2 win")