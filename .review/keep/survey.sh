cd /home/user/slow.voyage
b=$1; shift
exec nohup timeout 14000 bun scripts/long-steps.ts --root=.review/$b/client "$@"
