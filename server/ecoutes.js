'use strict';
// =====================================================================
// Écoutes Spotify pour « Plus ou moins » : auditeurs par mois des artistes, écoutes totales des sons.
// Spotify ne donne pas ces chiffres dans son API : ils viennent de kworb.net, qui les relève chaque jour.
// Une base est livrée avec le site ; le serveur la met à jour tout seul et garde le résultat dans DATA_DIR.
// =====================================================================
const fs = require('fs');
const path = require('path');
const { ARTISTS } = require('./artists');

const BASE_DATE = Date.UTC(2026, 11, 30);
// artistes déjà connus du site (artists.js) : nom | identifiant Spotify | auditeurs par mois
const KNOWN = `
Ninho|6Te49r3A6f5BiIgBRxH7FH|9241673
Booba|58wXmynHaAWI5hwlPZP3qL|5217372
Jul|3IW7ScrzXmPvZhB27hmfgy|10723493
SCH|2kXKa3aAFngGz2P4GjG5w2|4790723
Damso|2UwqpfQtNuhBwviIC0f2ie|6232012
Niska|7CUFPNi1TU8RowpnFRSsZV|6588242
Gims|0GOx72r5AAEKRGQFn3xqXK|16880117
Aya Nakamura|7IlRNXHjoOCgEAWN5qYksg|15859080
PLK|3DCWeG2J1fZeu0Oe6i5Q6m|6280853
Gazo|5gqmbbfjcikQBzPB5Hv13I|7019991
Tiakola|3vUMXQ9kPnZAQkMkZZ7Hfh|10626863
SDM|0LKAV3zJ8a8AIGnyc5OvfB|8308180
Naps|6W5uA6CNMf3hd2j4a2XWCx|3828779
Soprano|2RJBv9wXbW6m539q9NOfW1|3504998
Hamza|1WQPuG7Fbf4bru7nhGr7pW|5200745
Leto|6HCBnyTBSLdb3TFn2ayulY|5622671
Koba LaD|1q7T9rFQ2a2ukA1PU51fo3|3944035
Kaaris|1ntQKIMIgESKpKoNXVBvQg|3504349
Alonzo|2z2TRvloJt4EfUNQp9rHAi|4206069
Vald|3CnCGFxXbOA8bAK54jR8js|1396532
Orelsan|4FpJcNgOvIpSBeJgRg3OfN|2819880
Nekfeu|4LXBc13z5EWsc5N32bLxfH|2770218
Dadju|2zHzn2oA1QJOB8SPIpoiYD|6900940
Soolking|0GgY7hjMoGDsX8ZDe2mwds|5500938
Lacrim|7DUTsWY3RBd64vh8UtgtYA|4946950
La Fouine|6QS84S3i4gwdEKqWoTtDLd|4473745
Rohff|32UhRcgdXO6LdLhOpfIdxp|1508663
Maes|6L34dW6SKMSDaGIfYDU19j|5124719
Zola|54kCbQZaZWHnwwj9VP2hn4|2046212
Werenoi|3YBJLs7RqR0aPGBgU27nDh|7045934
Sofiane|6qFt3TjvxMt77YGsktWG8Z|1793901
Kalash|3J7r4VsNmuWixU0nXvyPd8|4118939
Disiz|7rz6ZZErn5YFDteXKhyf3g|3274812
PNL|3NH8t45zOTqzlZgBvZRjvB|5533694
MC Solaar|3nU8TSIICYDbUqRpJISTRE|1308441
Laylow|0LnhY2fzptb0QEs5Q5gM7S|1995153
Josman|6dbdXbyAWk2qx8Qttw0knR|2910136
Dinos|1QPdp5duV6lV4XINCzjwQ2|2631546
Freeze Corleone|76Pl0epAMXVXJspaSuz8im|2510074
Bigflo & Oli|5mmEMfYChd6MImBagU7zCs|2609552
Sexion d'Assaut|4vnmifnGOeRXfNTRtgd4Tj|3311507
Youssoupha|5DW7NxqQ2875JtjuV7KMn4|2080393
Luidji|3bRGJQd7b4lE3ZAEMfOXJp|1635379
Ziak|2ubn2zwyYaLdHOCKnTouU2|1306040
Theodora|3PpJbrAbphauEun8Xf9tD2|7841073
Drake|3TVXtAsR1Inumwj472S9r4|96111095
Travis Scott|0Y5tJX1MQlPlqiwlOH1tJY|67096287
Future|1RyvyyTE3xzB2ZywiAwp0i|52322127
Lil Wayne|55Aa2cqylxrFIXC767Z865|47922460
Kanye West|5K4W6rqBFWDnAN6FQUkS6x|70874209
Eminem|7dGJo4pcD2V6oG8kP0tJRR|73346554
Kendrick Lamar|2YZyLoL8N0Wb9xBt1NhZWg|69318386
21 Savage|1URnnhqYAYcrqrcwql10ft|41577473
Nicki Minaj|0hCNtLu0JehylgoiP8L4Gh|43931237
Young Thug|50co4Is1HCEo8bhOyUWKpn|29344393
Rick Ross|1sBkRIssrMs1AbVkOJbc7a|17945579
Lil Baby|5f7VJjfbwm532GiveGC0ZK|33485395
Post Malone|246dkjvS1zLTtiykXe5h60|60183071
A$AP Rocky|13ubrt8QOOCPljQ2FL1Kca|38784403
Snoop Dogg|7hJcb9fa4alzcOq3EaNPoG|38371877
J. Cole|6l3HvQ5sa6mXTsMTB19rO5|39714369
Chris Brown|7bXgB6jMjp9ATFy66eO08Z|56313475
Gunna|2hlmm7s2ICUX0LVIhVFlZQ|33577099
Lil Uzi Vert|4O15NlyKLIASxsJ0PrXPfz|29491243
JAY-Z|3nFkdlSjzX9mRTtwJOzDYB|53749048
Cardi B|4kYSro6naA4h99UJvo89HB|32094095
Tyler, The Creator|4V8LLVI7PbaPR0K2TGSxFF|39120295
50 Cent|3q7HBObVc0L8jNeTe5Gofh|45838601
2Pac|1ZwdS5xdxEREPySFridCfh|27864427
The Notorious B.I.G.|5me0Irg2ANcsgc93uaYrpb|26014510
Mac Miller|4LLpKhyESsyAXpc4laK94U|38548929
Juice WRLD|4MCBfE4596Uoi2O4DtmEMz|30235285
XXXTENTACION|15UsOTVnJzReFVN1VCnxy4|30713476
Playboi Carti|699OTQXzgjhIYAHMy9RyPD|42414595
Doja Cat|5cj0lLjcoR7YOSnhnX0Po5|57527182
Migos|6oMuImdp5ZcFhWP0ESe6mG|19304946
Nas|20qISvAhX20dpIbOOzGK3q|9298880
Kid Cudi|0fA0VVWsXO9YnASrzqfmYu|26038384
Don Toliver|4Gso3d4CscCijv0lmajZWs|53320253
Central Cee|5H4yInM5zmHqpKIoMNAx4r|20982202
SZA|7tYKF4w9nC0nq9CsPZTHyP|85924007
Childish Gambino|73sIBHcqh3Z3NyqHKZ7FOL|32521607
Dr. Dre|6DPYiyq5kWVQS4RGwxzPC7|22116569
Missy Elliott|2wIVse2owClT7go1WT98tk|8707685
OutKast|1G9G7WwrXka3Z1r7aIDjI7|26692771
Rihanna|5pKCCKE2ajJHZ9KAiaK11H|114731551
David Guetta|1Cs0zKBU1kc0i8ypK3B9ai|78298509
Beyoncé|6vWDO969PvNqNYHIOW5v0m|60966284
Bruno Mars|0du5cEVh5yTK9QJze8zA0C|122444132
Justin Bieber|1uNFoZAHBGtllmzznpCI3s|135175387
Dua Lipa|6M2wZ9GZgrQXHCFfjv46we|72786894
Calvin Harris|7CajNmpbOovFoOoasH2HaY|68430013
Shakira|0EmeFodog0BfCgMzAIvKQp|79043177
Pitbull|0TnOYISbd1XYRBk9myaseg|74373918
Ed Sheeran|6eUKZXaKkcviH0Ku9w2n3V|99873617
The Weeknd|1Xyo4u8uXC1ZmMpatF05PJ|122136902
Ariana Grande|66CXWjxzNUsdJxJ2JdwvnR|133257660
Bad Bunny|4q3ewBCX7sLwd24euuV69X|93262457
J Balvin|1vyhD5VmyZ7KMfW5gqLgo5|72339162
DJ Snake|540vIaP2JwjQb9dm3aArA4|45525299
Sean Paul|3Isy6kedDrgPYoTS1dazA9|57000726
Akon|0z4gvV4rjIZ9wHck67ucSV|43431983
Stromae|5j4HeCoUlzhfWtjAfM1acR|17187948
Angèle|3QVolfxko2UyCOtexhVTli|6139906
Coldplay|4gzpq5DPGxSnKTe4SA8HAU|91678510
Selena Gomez|0C8ZW7ezQVs4URX5aX7Kqx|39189646
Lady Gaga|1HY2Jd0NmPuamShAr6KMms|96094853
Sia|5WUlDfRSoLAfcVSX1WnrxN|103941773
Black Eyed Peas|1yxSLGMDHlW21z4YXirZDS|61534912
Michael Jackson|3fMbdgg4jU18AjLCKBhRSm|78390520
Daft Punk|4tZwfgrHOc3mvqYlEYSvVi|28515403
Queen|1dfeR4HaWDbWqFHLkxsg1d|65875720
Taylor Swift|06HL4z0CvFAxyc27GXpf02|102584760
Madonna|6tbjWDEIzxoDsBA1FuhfPW|50160206
ABBA|0LcJLqbBmaGUft1e9Mm8HV|42551650
Linkin Park|6XyY86QOPPrYVGvF9ch6wz|53813541
Céline Dion|4S9EykWXhStSc15wEx8QFK|33119348
Indochine|7knmbOGe07k85GmK50vACB|2642133
Adele|4dpARuHxo51G3z768sgnrY|61142690
Bob Marley & The Wailers|2QsynagSdAqZj3U9HgDzjD|22091571
Billie Eilish|6qqNVTkY8uBg9cP3Jd7DAH|75717405
Mylène Farmer|0e04xgVBPU6mE2QkSHlufD|1497892
Prince|5a2EaR3hamoenG9rDuVn8j|24929854
The Beatles|3WrFJ7ztbogyGnTHbHJFl2|31704838
Whitney Houston|6XpaIBNiVzIetEPCWDvAFP|32860578
Imagine Dragons|53XhwfbYqKCa1cC15pYq2q|53281425
Elvis Presley|43ZHCT0cAZBISjO8DG9PnE|49485643
Calogero|5Nq9MbzweBc5oL4WzsECx4|1704615
Nirvana|6olE6TJLqED3rqDCT0FyPh|39025847
Phil Collins|4lxfqrEsLX6N1N4OCSkILp|34299612
Daddy Yankee|4VMYDCV2IEDYJArk749S6m|68592763
Radiohead|4Z8W4fKeB5YxbusRsdQVPb|47164858
Gorillaz|3AA28KZvwAUcZuOKwyblJQ|37638245
Arctic Monkeys|7Ln80lUS6He07XvHI8qqHH|59660695
Red Hot Chili Peppers|0L8ExT028jH3ddEcZwqJJ5|42150298
AC/DC|711MCceyCBcFnzjGY4Q7Un|36232556
Metallica|2ye2Wgw4gimLv2eAKyk1NB|33545272
Pink Floyd|0k17h0D3J5VfsdmQ1iZtE9|29283252
The Rolling Stones|22bE4uQ6baNwSHPVcDxLCe|26906296
U2|51Blml2LZPmy7TTiAg47vQ|26306005
Muse|12Chz98pHFMPJEknJQMWvI|17560865
Green Day|7oPftvlwr6VrsViSDV7fJY|39480039
Maroon 5|04gDigrS5kc9YWfZHwBETP|75143424
OneRepublic|5Pwc4xIPtQLFEnJriah9YJ|47385469
Katy Perry|6jJ0s89eD6GaHleKKya26X|91836946
Miley Cyrus|5YGY8feqx7naU7z4HrwZM6|56984653
Harry Styles|6KImCVD70vtIoJWnq6nGn3|64368714
Olivia Rodrigo|1McMsnEElThX1knmY4oliG|85585933
Sabrina Carpenter|74KM79TiuVKeVCqs8QtB0B|67308261
Lana Del Rey|00FQb4jTyendYWaN8pK0wa|75811667
Justin Timberlake|31TPClRtHm23RisEBtV3X7|56891450
Britney Spears|26dSoYclwsYLMAKD3tpOr4|67783397
Usher|23zg3TcAtWQy7J6upgbUnj|48937041
Alicia Keys|3DiDSECUqqY1AuBP8qtaIa|54835758
Amy Winehouse|6Q192DXotxtaysaqNPy5yR|22497925
Jean-Jacques Goldman|2Cx19OTMqa6gpz2l60cGG2|1848110
Johnny Hallyday|2HALYSe657tNJ1iKVXP2xA|1991847
Francis Cabrel|5uo5NwSONVNfvSHHMQrHAv|3065148
Vianney|4Nrd0CtP8txoQhnnlRA6V6|2696288
Louane|7wjeXCtRND2ZdKfMJFu6JC|2735383
Kendji Girac|4IS4EyXNmiI2w5SRCjMtEF|2225758
M. Pokora|6euPnGzBlDysAC5ecVguNZ|1553912
Zaho de Sagazan|38GSybQjdc6sxptciOkxMq|1507460
Slimane|4OV6uYSnHxSYkjDYuBVBUz|2096957
Karol G|790FomKkXshlbRYZFtlgla|72972287
ROSALÍA|7ltDVBr6mKbRvohxheJ9h1|26506011
BTS|3Nrfpe0tUJi4K4DXYWgMUX|29864035
BLACKPINK|41MozSoPIsD1dJM0CLPjZF|18150127
Avicii|1vCWHaC5f2uS3yhpwWbIA6|40515488
Kygo|23fqKkggKUBHNkbKtXEls4|23851581
Martin Garrix|60d24wfXkVzDSfLS6hyCjZ|21691806
Burna Boy|3wcj11K77LjEY1PkEazffa|39754135`;
// d'autres artistes, seulement pour ce jeu : style | nom | identifiant Deezer (photo, extrait) | identifiant Spotify | auditeurs par mois
const MORE = `
fr|L2B|13790723|4hYxvgmTzS29XAXlo5adgM|6084064
fr|Favé|168275777|4wAqlYtTaaHELEgyCh9KjG|3970733
fr|KeBlack|7459268|7x3eTVPlBiPjXHn3qotY86|5397767
fr|Franglish|10695573|4uJNQGa3L2frXDxwgouTIw|4862808
fr|Tayc|12526056|7gU9VyFRN3JWPJ5oHOil60|6057668
fr|Hornet La Frappe|6545727|1kwzW1IszUiq4Gs9BFesvW|1929159
fr|Timal|74463|2ptKt4yP4mYRZmvi09JYyi|2491093
fr|Heuss L'enfoiré|13645509|3YwqjMyrRfuixi2pbgTGCE|5005435
fr|Guy2Bezbar|11026886|07h4CCFmlXkwx0g4PL5Uuh|4061021
fr|Kerchak|162070292|1nRbtbdYK51y71nVOxu332|2298278
fr|La Mano 1.9|184573357|78iJ2FMbYAFY3djO4PbWZi|5926921
fr|Triangle des Bermudes|222898665|3HmSuQk0VaGhv9hX22h10J|4847365
fr|Djadja & Dinaz|9930130|5hREZP0zTQbTLkZ2M8RS4v|3410406
fr|Black M|4494623|7lMgpN1tEBQKpRoUMKB8iw|2004730
fr|Rim'K|256080|2eh8cEKZk4VeruUrGq748D|3652864
fr|Jungeli|220540115|6L8y2rKomt32RmT4wfwZS7|2631695
fr|Genezio|51968652|0PcU18DNfkn3pmbjy5yMFz|3344195
fr|Nono La Grinta|194146027|4P2HohWBtvSxxwabNDdYXN|5089125
fr|Diam's|388|6379rD5bSEwInazkKhZ9DM|2016916
fr|Ronisia|66228482|4krMq8pXkLVTGplpYgHlnV|3203793
fr|La Rvfleuze|174484227|6k9F0oaxCXxbdTFDTdZihN|7755213
fr|Himra|11736133|39SBljHcUD66edvRmiRqlS|1988173
fr|Zamdane|13152245|5CtPAGoxpJ4yLJLx6CSrO8|1750464
fr|Oboy|4986771|66Ok6bgC570sHkw08N20pZ|3000493
fr|Rsko|9976422|3L774tiJRvPmAS90pOLB44|2580775
fr|DA Uzi|11884111|3xEJ7cDz5rdg6VM8E6Mqhf|1817694
fr|Zkr|14240131|2yJ6lsLqG06r9bckSTQRt4|1553020
fr|Soso Maness|5594859|0oeiA5U9u1U45Gos5cywUU|1529739
fr|L'Algérino|13501|7kyIBL1EYouLqC8vw7IOui|1479524
fr|Lartiste|1670355|6HhnhnxLsowYuuejvku0Bz|3115913
fr|MHD|881751|4WnAHZz1pgl8hus8hidIRV|4418938
pop|Vitaa|11971|0Ntl0oWMPWfBOoi9Qcr9ht|3108246
pop|Amel Bent|1765|15jZ8OLtnGATWHlQkltG7f|1857115
pop|Pomme|5382747|6e3pZKXUxrPfnUPJ960Hd9|4785774
pop|Christophe Maé|11907|7jgnJBnpZTiGnCF2Wvka2Z|2492417
pop|Zaz|71069|1mbgj8ERPs8lWi7t5cYrdy|2926273
pop|Édith Piaf|2908|1WPcVNert9hn7mHsPKDn7j|2758842
pop|Charles Aznavour|1001|2hgP9Ap2tc10R5jrQaEpMT|4081795
pop|Renaud|21|15uNxh8omvRvH71kcdIe2r|2266338
pop|Joe Dassin|2636|64LCTpIu9Iji2EPaxxPpxF|3537266
pop|Phoenix|15|1xU878Z1QtBldR7ru9owdU|6116872
pop|M83|678|63MQldklfxkjYDoUE4Tppz|16806689
pop|L'Impératrice|4043887|4PwlsrN0t5mLN0C827cbEU|2644776
pop|Jain|5951582|2HHmvvSQ44ePDH7IKVzgK0|3050475
us|Megan Thee Stallion|12816021|181bsRPaVXVlUKXrxwZfHK|24987612
us|Metro Boomin|4968870|0iEtIxbK0KxaSlF7G42ZOp|43032779
us|Pop Smoke|58447102|0eDvMgVFoNV3TpwtrVCoTj|15093605
us|Lil Nas X|15166511|7jVv8c5Fj3E9VhNjxT4snq|17067704
us|Wiz Khalifa|74804|137W8MRPWKqSmrBGDBFSop|43549864
us|Macklemore|152291|3JhNCzhSMTxs9WLGJJxWOY|30782569
us|Kodak Black|7260670|46SHBwWsqBkxI7EeeBEQG7|35863989
us|Lil Durk|3977201|3hcs9uc56yIGFCSy9leWe7|18171940
us|Offset|68334|4DdkRBBYG6Yk9Ka8tdJ9BW|19853578
us|Quavo|5059044|0VRj0yCOv2FXJNP47XQnx5|14859599
us|Ice Spice|102426952|3LZZPxNDGDFVSIPqf4JuEf|10783352
us|Doechii|51965252|4E2rKHVDssGJm2SCDOMMJB|23283732
us|Skepta|432022|2p1fiYHYiXz9qi0JJyxBzN|16422733
us|Stormzy|4841158|2SrSdSvpminqmStGELCSNd|7816602
us|Yeat|13639985|3qiHUAX7zY4Qnjx8TNUzVx|17626441
us|Wu-Tang Clan|273|34EP7KEpOjXcM2TCat1ISk|6829572
us|Coolio|99|3y24n3XhZ96wgwRXjvS17T|18099640
us|Busta Rhymes|796|1YfEcTuGvBQ8xSD1f53UnK|14100553
us|Pharrell Williams|103|2RdwBSPQiwcmiDo9kixcl8|34921749
us|T-Pain|323|3aQeKQSyrW4qWr35idm0cy|23342627
us|Flo Rida|64333|0jnsk9HBra6NMjO2oANoPY|40365223
us|Jack Harlow|9093938|2LIk90788K0zvyj2JJVwkJ|23435275
pop|Tame Impala|134790|5INjqkS1o8h1imAzPqGZBb|76163488
pop|Hozier|5062414|2FXC3k01G6Gw61bmprjgqS|39474143
pop|Sam Smith|1097709|2wY79sveU1sp5g7SokKOiI|57125441
pop|Shawn Mendes|5962948|7n2wHs1TKAczGzO7Dd2rGr|56662315
pop|Charlie Puth|1362735|6VuMaDnrHyPL1p4EHjYLi7|48482534
pop|Camila Cabello|9236850|4nDoRrQiYLoBzwC5BhVJzF|47937352
pop|Tate McRae|13817211|45dkTj5sMRSjrmBSBeiHym|51160309
pop|Chappell Roan|12945219|7GlBOeep6PqTfFi59PTUUN|33013352
pop|Benson Boone|146543992|22wbnEMDvgVIAGdFeek6ET|34969978
pop|Teddy Swims|64927672|33qOK5uJ8AR2xuQQAhHump|44216719
pop|Rema|5259966|46pWGuE3dSwY3bMMXGBvVS|27442414
pop|Tyla|1220981|3SozjO3Lat463tQICI9LcE|20440185
pop|Wizkid|3933641|3tVQdUvClmAT7URs9V3rsp|14914819
pop|ROSÉ|126335112|3eVa5w3URK5duf6eyVDbu9|22900449
pop|Lorde|4448485|163tK9Wjr9P9DmM0AVK7lm|24587436
pop|Halsey|5292512|26VFTg2z8YR0cCuwLzESi2|53752116
pop|One Direction|1007876|4AK6F7OLvEQ5QYCBNiQWHq|42938851
pop|Jason Derulo|249599|07YZf4WDAMNwqr4jfgOZ8y|38030062
pop|Ne-Yo|104|21E3waRsmPlU7jZsS13rcj|45815209
pop|Fleetwood Mac|169|08GQAI4eElDnROBrJRGE0X|46816100
pop|Eagles|210|0ECwFtbIWEVNwjlrfc6xoL|51774306
pop|Guns N' Roses|663|3qm84nBOXUEQ2vnTfUTTFC|39601461
pop|Bon Jovi|637|58lV9VcRSjABbAbfWS6skp|35592358
pop|Oasis|927|2DaxqgrOhkeH0fpeiQq2f4|35972022
pop|The Cure|381|7bu3H8JO7d0UbMoVzbo70s|24191509
pop|Depeche Mode|545|762310PdDnwsDxAQxzQkfX|21462788
pop|David Bowie|997|0oSGxfWSnnOXhD2fKuz2Gy|21067404
pop|Elton John|413|3PhoLpVuITZKcymswpck5b|77214676
pop|Stevie Wonder|166|7guDJrEfX3qb6FEbdPA5qi|38607540
pop|Bee Gees|1450|1LZEQNv7sE11VDY3SdxQeN|28189551
pop|Rauw Alejandro|11289472|1mcTU81TzQhprhouKaTkpq|55994719
pop|Maluma|1424602|1r4hJ1h58CWwUQe3MxPuau|49468593
pop|Peso Pluma|80365122|12GqGscKJx3aE4t07u7eVZ|46029222
pop|Anitta|4390053|7FNnA9vBm6EKceENgCGRMb|36179335
pop|Enrique Iglesias|2792|7qG3b048QCHVRO5Pv1T5lw|35904862
pop|Jennifer Lopez|45|2DlGxzQSjYe5N6G9nkYghR|40639597
pop|Mariah Carey|65|4iHNK0tOyZPYnBU7nGAgpQ|108742689
pop|Christina Aguilera|116|1l7ZsJRRS8wlW3WfJfPfNS|34023754
pop|P!nk|69925|1KCSPY1glIKqW2TotWuXOR|47199701
pop|Kesha|280627|6LqNN22kT3074XbTVUrhzX|46412796
pop|Swedish House Mafia|407188|1h6Cn3P4NGzXbaXidqURXs|27710940
pop|Marshmello|7890702|64KEffDW9EtZ1y2vBYgq8T|50594139
pop|The Chainsmokers|4104927|69GGBxA162lTqCwzJG5jLp|48964820
pop|Skrillex|525643|5he5w2lnU9x7JFhnwcekXX|19935767
pop|Fred again..|76053262|4oLeXFyACqeem2VImYeBFe|27594605
pop|Cigarettes After Sex|9568982|1QAJqy2dA3ihHBFIHRphZj|33327626
pop|The Neighbourhood|296861|77SW9BnxLY8rJ0RciFqkHh|49345422
pop|Twenty One Pilots|647650|3YQKmKGau1PzlVlkL1iodx|38934360
pop|Paramore|10977|74XFHRwlV6OrjEM0A2NCMF|32699513
pop|System Of A Down|458|5eAWCfyUhZtHHtBdNk56l1|25803143
pop|Rammstein|464|6wWVKhxIU2cEi0K81v7HvP|13553068`;

const byName = new Map(ARTISTS.map((a) => [a.name, a]));
const LIST = [
  ...KNOWN.trim().split('\n').map((l) => { const [name, sid, n] = l.split('|'), a = byName.get(name); return a && { id: a.id, style: a.style, name, picture: a.picture, sid, listeners: +n }; }).filter(Boolean),
  ...MORE.trim().split('\n').map((l) => { const [style, name, id, sid, n] = l.split('|'); return { id, style, name, picture: `https://api.deezer.com/artist/${id}/image?size=big`, sid, listeners: +n }; }),
];
const bySid = new Map(LIST.map((a) => [a.sid, a]));

const FILE = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'ecoutes.json');
const data = { at: BASE_DATE, songsAt: 0, songs: {} }; // songs : identifiant Spotify de l'artiste -> [[titre, écoutes]]
function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const [sid, n] of Object.entries(j.listeners || {})) if (bySid.has(sid) && n > 0) bySid.get(sid).listeners = n;
    if (j.at > data.at) data.at = j.at;
    data.songsAt = j.songsAt || 0;
    data.songs = j.songs || {};
  } catch {}
}
function save() {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE + '.tmp', JSON.stringify({ at: data.at, songsAt: data.songsAt, listeners: Object.fromEntries(LIST.map((a) => [a.sid, a.listeners])), songs: data.songs }));
    fs.renameSync(FILE + '.tmp', FILE);
  } catch (e) { console.error('écoutes :', e.message); }
}

const unesc = (s) => s.replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&apos;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
// page « auditeurs par mois » : une ligne par artiste
function parseListeners(html) {
  const out = new Map();
  for (const m of html.matchAll(/artist\/(\w{22})_songs\.html"[^>]*>[^<]*<\/a>[\s\S]*?<\/td>\s*<td[^>]*>([\d,]+)<\/td>/g)) if (!out.has(m[1])) out.set(m[1], +m[2].replace(/,/g, ''));
  return out;
}
// page d'un artiste : ses sons, du plus écouté au moins écouté. Une étoile devant le titre : il n'est qu'invité.
function parseSongs(html, max = 10) {
  const out = [], seen = new Set();
  for (const m of html.matchAll(/<tr>\s*<td class="text"><div>([\s\S]*?)<\/div><\/td>\s*<td[^>]*>([\d,]+)<\/td>/g)) {
    const raw = unesc(m[1]);
    if (!/open\.spotify\.com\/track/.test(m[1]) || raw.startsWith('*')) continue;
    if (/\b(live|remix|sped up|slowed|instrumental|acoustic|acoustique|karaoke|mixed|demo)\b/i.test(raw)) continue;
    const title = raw.replace(/\s*[([](feat|ft|with|avec)\b[^)\]]*[)\]]/gi, '').replace(/\s+[-–]\s+.*(remaster|version|edit|from |bonus|single|mono|stereo).*$/i, '').replace(/\s*[([][^)\]]*(remaster|version|edit|bonus)[^)\]]*[)\]]/gi, '').trim();
    const k = title.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push([title.slice(0, 120), +m[2].replace(/,/g, '')]);
    if (out.length >= max) break;
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref());
async function page(p) {
  const r = await fetch('https://kworb.net/spotify/' + p, { headers: { 'User-Agent': 'HitVersus (+https://hitversus.com ; contact@hitversus.com)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(p + ' ' + r.status);
  return r.text();
}
let busy = false;
async function refresh() {
  if (busy) return;
  busy = true;
  try {
    if (Date.now() - data.at > 20 * 3600e3 || !data.checked) {
      let n = 0;
      const got = new Map();
      for (const p of ['listeners.html', 'listeners2.html', 'listeners3.html', 'listeners4.html', 'listeners5.html']) { for (const [sid, v] of parseListeners(await page(p))) if (!got.has(sid)) got.set(sid, v); await sleep(2500); }
      for (const a of LIST) if (got.get(a.sid) > 0) { a.listeners = got.get(a.sid); n++; }
      // une page qui a changé de forme ne doit rien casser : on garde alors les chiffres d'avant
      if (n > LIST.length * 0.6) { data.at = Date.now(); data.checked = true; save(); console.log(`écoutes : ${n} artistes à jour`); } else console.error(`écoutes : seulement ${n} artistes lus`);
    }
    if (Date.now() - data.songsAt > 6 * 86400e3) {
      let n = 0;
      const first = !data.songsAt; // premier relevé interrompu par un redémarrage : on reprend où il en était
      for (const a of LIST) {
        if (first && data.songs[a.sid]) { n++; continue; }
        try { const l = parseSongs(await page(`artist/${a.sid}_songs.html`)); if (l.length) { data.songs[a.sid] = l; n++; } } catch {}
        if (n && n % 40 === 0) save();
        await sleep(1500);
      }
      if (n > LIST.length * 0.6) data.songsAt = Date.now();
      save();
      console.log(`écoutes : sons de ${n} artistes`);
    }
  } catch (e) { console.error('écoutes :', e.message); } finally { busy = false; }
}

load();
if (process.env.DEMO === '1') {
  for (const a of LIST) data.songs[a.sid] = Array.from({ length: 5 }, (_, i) => [`Son ${i + 1} de ${a.name}`, Math.round(a.listeners * (9 - i * 1.3))]);
} else {
  setTimeout(refresh, 20 * 1000).unref();
  setInterval(refresh, 6 * 3600 * 1000).unref();
}

const artists = (who) => LIST.filter((a) => who === 'tout' || a.style === who).map((a) => ({ id: a.id, name: a.name, sub: '', picture: a.picture, value: a.listeners }));
const songs = (who) => LIST.filter((a) => who === 'tout' || a.style === who).flatMap((a) => (data.songs[a.sid] || []).filter((x) => x[1] >= 3e6).map(([t, n]) => ({ id: a.sid + ':' + t, name: t.replace(/\s+-\s+.*$/, '') || t, sub: a.name, picture: a.picture, value: n, song: true })));
module.exports = { artists, songs, date: () => data.at, songsReady: () => ['fr', 'us', 'pop'].every((w) => songs(w).length >= 60), parseListeners, parseSongs, LIST };
