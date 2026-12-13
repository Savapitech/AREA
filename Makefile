include utils.mk

DOCS_THEME_DIR	= External/doxygen-awesome-css
DOCS_THEME_TAG	= v2.3.4

all: docs

setup:
	@ ./tools/setup.sh

up:
	@ docker compose up --build -d
	@ port=$$(grep -E '^FRONTEND_PORT=' .env 2>/dev/null | cut -d= -f2); \
		$(LOG_TIME) "$(C_BLUE) OK $(C_GREEN) web client on http://localhost:$${port:-3001} $(C_RESET)"

down:
	@ docker compose down

apk:
	@ docker compose --profile mobile up --build client_mobile
	@ port=$$(grep -E '^FRONTEND_PORT=' .env 2>/dev/null | cut -d= -f2); \
		$(LOG_TIME) "$(C_BLUE) OK $(C_GREEN) APK on http://localhost:$${port:-3001}/client.apk $(C_RESET)"

$(DOCS_THEME_DIR):
	@ git -c advice.detachedHead=false clone --quiet --depth 1 --branch $(DOCS_THEME_TAG) \
		https://github.com/jothepro/doxygen-awesome-css.git $(DOCS_THEME_DIR)

docs: $(DOCS_THEME_DIR)
	@ cmake -E make_directory build/docs
	@ doxygen docs/Doxyfile
	@ $(LOG_TIME) "$(C_BLUE) OK $(C_GREEN) docs written to build/docs/html $(C_RESET)"

backup:
	@ docker compose run --rm backup --once

restore:
	@ ./tools/backup/restore.sh $(BACKUP)

backend-bench:
	@ ./pocs/backend/backend-bench/run.sh

orm-bench:
	@ ./pocs/database/orm-poc/run.sh

persistence-bench:
	@ ./pocs/database/persistence-poc/run.sh

clean:
	@ rm -rf build/docs

fclean: clean
	@ rm -rf External

re: fclean all

.PHONY: all setup up down apk docs backup restore backend-bench orm-bench persistence-bench clean fclean re
