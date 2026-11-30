set dotenv-load := true

# Submit DSL pipeline to Azure ML for training. For local submission only
run:
    bun start

# Format code to match prettier specifications and organize imports
format:
    bun run format

# Check the format
check:
    bun run format:check

# Perform a typecheck for the application
typecheck:
    bun run typecheck
