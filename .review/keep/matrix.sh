cd /home/user/car; rm -rf .review/shots ../carbase/.review/shots
run() { name=$1; set=$2; states=$3; views=$4
 (cd ../carbase; timeout 280 bun .review/keep/car.ts $name "$set" $states $views all > .review/$name.txt 2>&1) &
 timeout 280 bun .review/keep/car.ts $name "$set" $states $views all > .review/$name.txt 2>&1 & wait; echo done $name; }
run night '{"daylight":"night"}' clean,dusty,rain chase,front,cockpit
run roadster '{"vehicle":"roadster","color":"#d8d8d8"}' clean,trace,muddy,washed,painted chase,side,cockpit
run bus '{"vehicle":"bus"}' clean,dusty,washed chase,front,cockpit
run bike '{"vehicle":"motorcycle"}' clean,muddy,soaked chase,side
run wet '{"weather":"rain","vehicle":"supercar","color":"#2255aa"}' clean,film,rain chase,front,cockpit
echo ALL
