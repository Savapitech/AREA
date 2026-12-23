{{- define "area.redisSentinels" -}}
{{- $nodes := list -}}
{{- range $i := until (int .Values.redis.replica.replicaCount) -}}
{{- $nodes = append $nodes (printf "redis-node-%d.redis-headless:26379" $i) -}}
{{- end -}}
{{- join "," $nodes -}}
{{- end -}}
