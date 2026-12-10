$ErrorActionPreference = "Stop"

function Assert-NativeSuccess {
    param([string]$Message)
    if ($LASTEXITCODE -ne 0) { throw $Message }
}

Write-Host "Validating Docker Compose configuration..."
docker compose config --quiet
Assert-NativeSuccess "Invalid Docker Compose configuration"

Write-Host "Building Docker images..."
docker compose build
Assert-NativeSuccess "Docker build failed"

Write-Host "Starting services..."
docker compose up -d --wait --wait-timeout 120
Assert-NativeSuccess "Services failed to become healthy"

Write-Host "Checking Prisma migration status..."
docker compose run --rm --no-deps migrate
Assert-NativeSuccess "Prisma migrate deploy failed"

Write-Host "Testing frontend..."
$frontend = Invoke-WebRequest -Uri "http://localhost:8080/" -UseBasicParsing -TimeoutSec 10
if ($frontend.StatusCode -ne 200) { throw "Frontend test failed" }

Write-Host "Testing API health..."
$api = Invoke-RestMethod -Uri "http://localhost:5000/api/health" -TimeoutSec 10
if ($api.data.status -ne "healthy") { throw "API health test failed" }

Write-Host "Testing Nginx reverse proxy..."
$proxy = Invoke-RestMethod -Uri "http://localhost:8080/api/health" -TimeoutSec 10
if ($proxy.data.status -ne "healthy") { throw "Reverse proxy test failed" }

Write-Host "Testing frontend health..."
$health = Invoke-WebRequest -Uri "http://localhost:8080/health" -UseBasicParsing -TimeoutSec 10
if ($health.StatusCode -ne 200) { throw "Frontend health test failed" }

Write-Host "Checking non-root container users..."
$apiUid = docker compose exec -T api id -u
Assert-NativeSuccess "Unable to inspect API user"
$frontendUid = docker compose exec -T frontend id -u
Assert-NativeSuccess "Unable to inspect frontend user"
if ($apiUid.Trim() -eq "0") { throw "API is running as root" }
if ($frontendUid.Trim() -eq "0") { throw "Frontend is running as root" }

Write-Host "Checking PostgreSQL readiness..."
docker compose exec -T postgres pg_isready
Assert-NativeSuccess "PostgreSQL is not ready"

Write-Host "All Docker smoke tests passed!" -ForegroundColor Green
docker compose ps
