for i in $(seq 1 11); do grep -q "^exit" $1 && break; sleep 10; done; grep -a "^exit\|(fail)\|✔\|🥊 valid\| pass$\| fail$" $1 | tail; date
