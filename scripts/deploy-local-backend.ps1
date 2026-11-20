param(
    [string]$SourceRoot = "",
    [string]$WslDistro = "Ubuntu-24.04",
    [string]$BuildRootWsl = "",
    [string]$BuildDirWsl = "",
    [switch]$ReuseVerifiedArtifacts,
    [switch]$ForceFullValidation,
    [switch]$SkipTests,
    [switch]$NoRestart
)

$ErrorActionPreference = "Stop"
Import-Module (Join-Path $PSScriptRoot "deployment-common.psm1") -Force
$webRoot = Resolve-TileSimWebRoot $PSScriptRoot
$sourcePath = Resolve-TileSimBackendRepositoryRoot $webRoot $SourceRoot
if (-not (Test-Path -LiteralPath $sourcePath)) {
    throw "The TileSim backend repository was not found: $sourcePath. Run scripts/bootstrap-workbench.ps1 first or pass -SourceRoot."
}
$source = (Resolve-Path -LiteralPath $sourcePath).Path
$webRootWsl = ConvertTo-TileSimWslPath $webRoot
Assert-TileSimWslDistro $WslDistro
$runtimeRoot = Join-Path $webRoot "runtime"
$manifestPath = Join-Path $runtimeRoot "backend-current.json"
$node = Resolve-TileSimNode
$mutex = [System.Threading.Mutex]::new($false, "Local\TileSimBackendUpdate")
if ($SkipTests -and $ForceFullValidation) {
    throw "SkipTests and ForceFullValidation cannot be combined."
}
$fastPath = $ReuseVerifiedArtifacts -and -not $ForceFullValidation
$validationStateRootWsl = "/tmp/tilesim-web-deploy-validation-$([guid]::NewGuid().ToString('N'))"

function Invoke-Checked {
    param([string]$File, [string[]]$Arguments, [string]$WorkingDirectory = "")
    if ($WorkingDirectory) { Push-Location $WorkingDirectory }
    try {
        & $File @Arguments
        if ($LASTEXITCODE -ne 0) { throw "$File exited with code $LASTEXITCODE." }
    } finally {
        if ($WorkingDirectory) { Pop-Location }
    }
}

function Write-AtomicTextFile {
    param([string]$Path, [string]$Text)
    $directory = Split-Path -Parent $Path
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    $temporary = Join-Path $directory "$([System.IO.Path]::GetFileName($Path)).$PID.tmp"
    try {
        [System.IO.File]::WriteAllText($temporary, $Text, [System.Text.UTF8Encoding]::new($false))
        Move-Item -LiteralPath $temporary -Destination $Path -Force
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
    }
}

function Get-SourceStateDigest {
    param([string]$SourceRootWsl)
    $output = @(& wsl.exe -d $WslDistro --exec env "TILESIM_ROOT=$SourceRootWsl" python3 "$webRootWsl/bridge/server.py" --print-source-state-digest)
    if ($LASTEXITCODE -ne 0) { throw "Could not calculate the local backend source-state digest." }
    $digest = $output | Where-Object { $_ -match '^[0-9a-f]{64}$' } | Select-Object -Last 1
    if (-not $digest) { throw "The local backend source-state digest was not returned." }
    return $digest.Trim()
}

function Get-DirectoryDigest {
    param([string]$Directory, [string]$ExcludedNames = "")
    $arguments = @((Join-Path $PSScriptRoot "release-traceability.mjs"), $Directory)
    if ($ExcludedNames) { $arguments += $ExcludedNames }
    $digest = (& $node @arguments).Trim()
    if ($LASTEXITCODE -ne 0 -or $digest -notmatch '^[0-9a-f]{64}$') {
        throw "Could not calculate release traceability digest for $Directory."
    }
    return $digest
}

function Get-SchemaSetRevision {
    $output = @(& wsl.exe -d $WslDistro --exec python3 "$webRootWsl/bridge/server.py" --print-schema-set-revision)
    if ($LASTEXITCODE -ne 0) { throw "Could not calculate the Bridge schema-set revision." }
    $revision = $output | Where-Object { $_ -match '^sha256:[0-9a-f]{64}$' } | Select-Object -Last 1
    if (-not $revision) { throw "The Bridge schema-set revision was not returned." }
    return $revision.Trim()
}

function Invoke-BridgeValidation {
    # Never let deployment validation open the user's durable runtime state.
    # The existing Bridge may still own its WAL while this process runs, and
    # validation only needs an isolated temporary store.
    Invoke-Checked "wsl.exe" @(
        "-d", $WslDistro, "--cd", "$webRootWsl/bridge", "--exec", "env",
        "TILESIM_WEB_STATE_ROOT=$validationStateRootWsl",
        "TILESIM_AGENT_HARNESS_DB=$validationStateRootWsl/runtime/agent-harness.sqlite3",
        "TILESIM_AGENT_OPTIMIZATION_DB=$validationStateRootWsl/runtime/agent-harness-optimization.sqlite3",
        "TILESIM_AGENT_BATCH_DB=$validationStateRootWsl/runtime/agent-harness-batch.sqlite3",
        "TILESIM_AGENT_FLOW_DB=$validationStateRootWsl/runtime/agent-flow.sqlite3",
        "python3", "-m", "unittest", "test_server.py"
    )
}

function Remove-BridgeValidationState {
    if ($validationStateRootWsl -notmatch '^/tmp/tilesim-web-deploy-validation-[0-9a-f]{32}$') {
        return
    }
    try {
        & wsl.exe -d $WslDistro --exec rm -rf -- $validationStateRootWsl *> $null
    } catch {
        # Validation state is disposable; cleanup must not replace the real
        # deployment error with an unrelated WSL shutdown error.
    }
}

function Test-WslExecutable {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $false }
    # Recent WSL builds emit the localhost-proxy notice on stderr even when
    # the command succeeds.  With PowerShell's native-command error handling
    # enabled by this script, redirecting all streams to $null can still turn
    # that diagnostic into a terminating NativeCommandError.  Keep the probe
    # fail-closed on the exit code while treating the known stderr diagnostic
    # as non-fatal.
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        & wsl.exe -d $WslDistro --exec test -x $Path 2>$null 1>$null
        return $LASTEXITCODE -eq 0
    } finally {
        $ErrorActionPreference = $previousPreference
    }
}

function Get-WslFileDigest {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { throw "Cannot hash an empty WSL path." }
    $output = @(& wsl.exe -d $WslDistro --exec sha256sum -- $Path)
    if ($LASTEXITCODE -ne 0) { throw "Could not hash WSL file: $Path" }
    $digest = $output | Where-Object { $_ -match '^([0-9a-f]{64})\s' } | ForEach-Object { $matches[1] } | Select-Object -Last 1
    if (-not $digest) { throw "WSL did not return a SHA-256 digest for: $Path" }
    return $digest.Trim()
}

function Get-ManifestValue {
    param([object]$Manifest, [string]$Name)
    if ($null -eq $Manifest) { return $null }
    $property = $Manifest.PSObject.Properties[$Name]
    if ($null -eq $property) { return $null }
    return $property.Value
}

function Test-ReusableBackendBuild {
    param(
        [object]$Manifest,
        [string]$SourceRoot,
        [string]$Revision,
        [string]$SourceDigest,
        [string]$BuildDirectory,
        [switch]$AllowSkippedTests
    )
    if (-not $fastPath -or $null -eq $Manifest) { return $false }
    if ((Get-ManifestValue $Manifest "deployment_mode") -ne "local_worktree_snapshot") { return $false }
    if ([string](Get-ManifestValue $Manifest "wsl_distro") -ne $WslDistro) { return $false }
    $manifestSourceValue = Get-ManifestValue $Manifest "source_root_windows"
    if ([string]::IsNullOrWhiteSpace([string]$manifestSourceValue)) { return $false }
    $manifestSource = ([System.IO.Path]::GetFullPath([string]$manifestSourceValue)).TrimEnd('\', '/')
    $requestedSource = ([System.IO.Path]::GetFullPath($SourceRoot)).TrimEnd('\', '/')
    if (-not $manifestSource.Equals($requestedSource, [System.StringComparison]::OrdinalIgnoreCase)) {
        return $false
    }
    if ([string](Get-ManifestValue $Manifest "source_revision") -ne $Revision -or
        [string](Get-ManifestValue $Manifest "build_revision") -ne $Revision -or
        [string](Get-ManifestValue $Manifest "source_state_digest") -ne $SourceDigest -or
        [string](Get-ManifestValue $Manifest "build_state_digest") -ne $SourceDigest -or
        [string](Get-ManifestValue $Manifest "build_dir_wsl") -ne $BuildDirectory) {
        return $false
    }
    $validation = Get-ManifestValue $Manifest "validation"
    $ctestStatus = [string](Get-ManifestValue $validation "tilesim_ctest")
    $ctestVerified = $ctestStatus -match '^([1-9][0-9]*)/\1$'
    $ctestSkipped = $ctestStatus -eq "skipped:not-run"
    if (-not $ctestVerified -and -not ($AllowSkippedTests -and $ctestSkipped)) { return $false }
    $cliPath = [string](Get-ManifestValue $Manifest "tilesim_cli_wsl")
    if ($cliPath -ne "$BuildDirectory/TileSimCLI" -or -not (Test-WslExecutable $cliPath)) { return $false }
    $declaredCliDigest = [string](Get-ManifestValue $Manifest "tilesim_cli_digest")
    if ($declaredCliDigest -notmatch '^[0-9a-f]{64}$' -or (Get-WslFileDigest $cliPath) -ne $declaredCliDigest) { return $false }
    return $true
}

function Get-ReusableWebRelease {
    param(
        [object]$Manifest,
        [string]$WebSourceDigest,
        [string]$SchemaSetRevision
    )
    if (-not $fastPath -or $null -eq $Manifest) { return $null }
    $releaseRootValue = Get-ManifestValue $Manifest "web_release_root_windows"
    $buildDigestValue = Get-ManifestValue $Manifest "web_build_digest"
    if ([string](Get-ManifestValue $Manifest "web_source_state_digest") -ne $WebSourceDigest -or
        [string](Get-ManifestValue $Manifest "schema_set_revision") -ne $SchemaSetRevision -or
        [string]::IsNullOrWhiteSpace([string]$releaseRootValue) -or
        [string]::IsNullOrWhiteSpace([string]$buildDigestValue)) {
        return $null
    }
    $releaseRoot = [string]$releaseRootValue
    $releasesRoot = [System.IO.Path]::GetFullPath((Join-Path $runtimeRoot "releases")).TrimEnd('\', '/')
    $resolvedRelease = [System.IO.Path]::GetFullPath($releaseRoot)
    if (-not ([System.IO.Path]::GetDirectoryName($resolvedRelease)).TrimEnd('\', '/').Equals(
        $releasesRoot, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }
    if (-not (Test-Path -LiteralPath $releaseRoot -PathType Container)) { return $null }
    $output = & $node (Join-Path $PSScriptRoot "release-snapshot.mjs") verify --release-root $releaseRoot 2>&1
    if ($LASTEXITCODE -ne 0) { return $null }
    try { $verified = ($output | Select-Object -Last 1) | ConvertFrom-Json } catch { return $null }
    if ([string](Get-ManifestValue $verified "web_source_state_digest") -ne $WebSourceDigest -or
        [string](Get-ManifestValue $verified "web_build_digest") -ne [string]$buildDigestValue -or
        [string](Get-ManifestValue $verified "schema_set_revision") -ne $SchemaSetRevision -or
        [string](Get-ManifestValue $verified "release_digest") -ne [string](Get-ManifestValue $Manifest "web_release_digest") -or
        [string](Get-ManifestValue (Get-ManifestValue $verified "bridge") "digest") -ne [string](Get-ManifestValue $Manifest "web_bridge_digest") -or
        [string](Get-ManifestValue (Get-ManifestValue $verified "static") "digest") -ne [string](Get-ManifestValue $Manifest "web_static_digest")) {
        return $null
    }
    return $verified
}

function New-WebReleaseSnapshot {
    param(
        [string]$WebRevision,
        [string]$WebSourceDigest,
        [string]$WebBuildDigest,
        [string]$SchemaSetRevision
    )
    $releaseRoot = Join-Path $runtimeRoot "releases"
    $output = & $node (Join-Path $PSScriptRoot "release-snapshot.mjs") create `
        --source-root $webRoot `
        --releases-root $releaseRoot `
        --web-source-revision $WebRevision `
        --web-source-state-digest $WebSourceDigest `
        --web-build-digest $WebBuildDigest `
        --schema-set-revision $SchemaSetRevision
    if ($LASTEXITCODE -ne 0) { throw "Could not create the immutable TileSim Web release snapshot." }
    return ($output | Select-Object -Last 1) | ConvertFrom-Json
}

function Start-DeployedBridge {
    $arguments = @(
        "-ManifestPath", $manifestPath,
        "-WslDistro", $WslDistro
    )
    if ($SkipTests) { $arguments += "-WithoutEvidenceAgent" }
    & (Join-Path $PSScriptRoot "start-workbench.ps1") @arguments
    if ($LASTEXITCODE -ne 0) { throw "Bridge restart returned exit code $LASTEXITCODE." }
}

if (-not $mutex.WaitOne(0)) { throw "Another backend deployment is already running." }
$previousManifestText = $null
$previousManifest = $null
$manifestWritten = $false
$restartAttempted = $false
try {
    if (Test-Path -LiteralPath $manifestPath) {
        $previousManifestText = Get-Content -Raw -LiteralPath $manifestPath
        $previousManifest = $previousManifestText | ConvertFrom-Json
    }
    $revision = (& git -C $source rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $revision -notmatch '^[0-9a-f]{40}$') {
        throw "Local backend source is not a valid Git worktree: $source"
    }
    $branch = (& git -C $source branch --show-current).Trim()
    if (-not $branch) { $branch = "detached" }
    $sourceWsl = ConvertTo-TileSimWslPath $source
    $manifestRevision = [string](Get-ManifestValue $previousManifest "source_revision")
    $manifestSourceDigest = [string](Get-ManifestValue $previousManifest "source_state_digest")
    $backendStatusLines = @(& git -C $source status --porcelain)
    $backendClean = $LASTEXITCODE -eq 0 -and -not ($backendStatusLines | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    if ($SkipTests -and $backendClean -and $manifestRevision -eq $revision -and $manifestSourceDigest -match '^[0-9a-f]{64}$') {
        $sourceDigest = $manifestSourceDigest
        Write-Output "SkipTests: backend Git worktree is unchanged, so its recorded source digest is reused."
    } else {
        $sourceDigest = Get-SourceStateDigest $sourceWsl
    }
    $webRevision = (& git -C $webRoot rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $webRevision -notmatch '^[0-9a-f]{40}$') {
        throw "TileSim Web source is not a valid Git worktree: $webRoot"
    }
    $webSourceDigest = Get-DirectoryDigest $webRoot
    if (-not $BuildDirWsl) {
        $previousManifest = if ($previousManifestText) {
            $previousManifestText | ConvertFrom-Json
        } else {
            $null
        }
        $previousMode = Get-ManifestValue $previousManifest "deployment_mode"
        $previousSource = Get-ManifestValue $previousManifest "source_root_windows"
        $previousBuildDir = Get-ManifestValue $previousManifest "build_dir_wsl"
        if ($previousMode -eq "local_worktree_snapshot" -and
            $previousSource -and
            ([System.IO.Path]::GetFullPath([string]$previousSource)).TrimEnd('\', '/').Equals(
                ([System.IO.Path]::GetFullPath($source)).TrimEnd('\', '/'),
                [System.StringComparison]::OrdinalIgnoreCase) -and
            $previousBuildDir) {
            $BuildDirWsl = $previousBuildDir
        } else {
            $resolvedBuildRootWsl = Resolve-TileSimWslBuildRoot $WslDistro $BuildRootWsl
            $BuildDirWsl = "$resolvedBuildRootWsl/local-builds/$($revision.Substring(0, 12))-snapshot"
        }
    }

    $bridgeSourceDigest = Get-DirectoryDigest (Join-Path $webRoot "bridge")
    $previousBridgeSourceDigest = [string](Get-ManifestValue $previousManifest "web_bridge_source_digest")
    $bridgeSourceUnchanged = $fastPath -and $previousBridgeSourceDigest -match '^[0-9a-f]{64}$' -and $previousBridgeSourceDigest -eq $bridgeSourceDigest
    $manifestSchema = [string](Get-ManifestValue $previousManifest "schema_set_revision")
    if ($SkipTests -and $bridgeSourceUnchanged -and $manifestSchema -match '^sha256:[0-9a-f]{64}$') {
        $schemaSetRevision = $manifestSchema
        Write-Output "SkipTests: Bridge source is unchanged, so the recorded schema revision is reused."
    } else {
        $schemaSetRevision = Get-SchemaSetRevision
    }
    $bridgeTestsExecuted = $false
    $backendReused = Test-ReusableBackendBuild $previousManifest $source $revision $sourceDigest $BuildDirWsl
    if (-not $backendReused -and $SkipTests) {
        $backendReused = Test-ReusableBackendBuild $previousManifest $source $revision $sourceDigest $BuildDirWsl -AllowSkippedTests
    }
    $webRelease = Get-ReusableWebRelease $previousManifest $webSourceDigest $schemaSetRevision
    $webReused = $null -ne $webRelease
    $webTestsSkipped = $false

    if ($backendReused) {
        $testStatus = [string](Get-ManifestValue (Get-ManifestValue $previousManifest "validation") "tilesim_ctest")
        if ($testStatus -eq "skipped:not-run") {
            Write-Output "Reusing the previous local TileSim build without a verified test result. Use -ForceFullValidation to run the full checks."
        } else {
            Write-Output "Reusing verified TileSim build and CTest result for unchanged backend state. Use -ForceFullValidation to rerun them."
        }
    } else {
        Write-Output "Building local TileSim snapshot $branch at state $sourceDigest"
        Invoke-Checked "wsl.exe" @(
            "-d", $WslDistro, "--exec", "env", "TILESIM_WSL_BUILD_DIR=$BuildDirWsl",
            "bash", "$sourceWsl/scripts/build_wsl.sh"
        )
        if ($SkipTests) {
            Write-Output "SkipTests: backend test suite was not run. This deployment is not a verified acceptance."
            $testStatus = "skipped:not-run"
        } else {
            Invoke-Checked "wsl.exe" @(
                "-d", $WslDistro, "--exec", "ctest", "--test-dir", $BuildDirWsl,
                "--output-on-failure", "-j1", "--repeat", "until-pass:2"
            )
            $testInventory = (& wsl.exe -d $WslDistro --exec ctest --test-dir $BuildDirWsl --show-only=json-v1 | Out-String) | ConvertFrom-Json
            if ($LASTEXITCODE -ne 0) { throw "Could not read the local backend CTest inventory." }
            $testCount = @($testInventory.tests).Count
            $testStatus = "$testCount/$testCount"
        }
    }
    $cliPath = "$BuildDirWsl/TileSimCLI"
    $manifestCliDigest = [string](Get-ManifestValue $previousManifest "tilesim_cli_digest")
    if ($SkipTests -and $backendReused -and $manifestCliDigest -match '^[0-9a-f]{64}$') {
        $cliDigest = $manifestCliDigest
    } else {
        $cliDigest = Get-WslFileDigest $cliPath
    }

    if ($webReused) {
        Write-Output "Reusing verified immutable Web release for unchanged Web state. Use -ForceFullValidation to rerun Web tests and build."
        $webBuildDigest = [string](Get-ManifestValue $previousManifest "web_build_digest")
    } elseif ($SkipTests) {
        Write-Output "SkipTests: building and publishing the Web release only."
        Invoke-Checked $node @((Join-Path $webRoot "node_modules\vite\bin\vite.js"), "build") $webRoot
        $webBuildDigest = Get-DirectoryDigest (Join-Path $webRoot "dist") ""
        $webTestsSkipped = $true
    } elseif ($fastPath -and $null -ne $previousManifest) {
        Write-Output "Fast path: validating contract drift and rebuilding changed Web sources; use -ForceFullValidation to rerun the full Vitest suite."
        Invoke-Checked $node @((Join-Path $webRoot "scripts\generate-contract-types.mjs"), "--check") $webRoot
        Invoke-Checked $node @((Join-Path $webRoot "scripts\generate-bridge-client.mjs"), "--check") $webRoot
        Invoke-Checked "wsl.exe" @(
            "-d", $WslDistro, "--cd", "$webRootWsl/bridge", "--exec",
            "python3", "check_schema_set_revision.py"
        )
        if ($bridgeSourceUnchanged) {
            Write-Output "Fast path: Bridge source is unchanged, so Bridge unittest is reused from the previous verified deployment."
        } else {
            Invoke-BridgeValidation
            Invoke-Checked "wsl.exe" @(
                "-d", $WslDistro, "--exec", "python3", "-m", "py_compile",
                "$webRootWsl/bridge/server.py"
            )
            $bridgeTestsExecuted = $true
        }
        Invoke-Checked $node @((Join-Path $webRoot "node_modules\vite\bin\vite.js"), "build") $webRoot
        $webBuildDigest = Get-DirectoryDigest (Join-Path $webRoot "dist") ""
    } else {
        Write-Output "Web source changed or no verified release matched; running the existing Bridge and Web validation flow."
        Invoke-BridgeValidation
        Invoke-Checked "wsl.exe" @(
            "-d", $WslDistro, "--exec", "python3", "-m", "py_compile",
            "$webRootWsl/bridge/server.py"
        )
        Invoke-Checked $node @((Join-Path $webRoot "node_modules\vitest\vitest.mjs"), "run") $webRoot
        Invoke-Checked $node @((Join-Path $webRoot "node_modules\vite\bin\vite.js"), "build") $webRoot
        $webBuildDigest = Get-DirectoryDigest (Join-Path $webRoot "dist") ""
        $bridgeTestsExecuted = $true
    }

    if (-not $SkipTests) {
        $verifiedDigest = Get-SourceStateDigest $sourceWsl
        if ($verifiedDigest -ne $sourceDigest) {
            throw "Local backend source changed during build or validation; deployment aborted."
        }
    }
    $verifiedWebSourceDigest = Get-DirectoryDigest $webRoot
    if ($verifiedWebSourceDigest -ne $webSourceDigest) {
        throw "TileSim Web source changed during build or validation; deployment aborted."
    }
    if (-not $webReused) {
        $webRelease = New-WebReleaseSnapshot $webRevision $webSourceDigest $webBuildDigest $schemaSetRevision
    }
    $webReleaseRootWsl = ConvertTo-TileSimWslPath $webRelease.release_root_windows
    $webStateRootWsl = ConvertTo-TileSimWslPath $webRoot

    New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
    $manifest = [ordered]@{
        deployment_mode = "local_worktree_snapshot"
        source_ref = "local:$branch"
        source_revision = $revision
        build_revision = $revision
        source_state_digest = $sourceDigest
        build_state_digest = $sourceDigest
        web_source_revision = $webRevision
        web_source_state_digest = $webSourceDigest
        web_build_digest = $webBuildDigest
        web_release_identity = $webRelease.identity
        web_release_digest = $webRelease.release_digest
        web_bridge_digest = $webRelease.bridge.digest
        web_static_digest = $webRelease.static.digest
        web_bridge_source_digest = $(if ($bridgeSourceUnchanged -or $bridgeTestsExecuted) { $bridgeSourceDigest } else { $previousBridgeSourceDigest })
        web_release_root_windows = $webRelease.release_root_windows
        web_release_root_wsl = $webReleaseRootWsl
        web_state_root_wsl = $webStateRootWsl
        schema_set_revision = $schemaSetRevision
        source_root_windows = $source
        tilesim_root_wsl = $sourceWsl
        build_dir_wsl = $BuildDirWsl
        tilesim_cli_wsl = "$BuildDirWsl/TileSimCLI"
        tilesim_cli_digest = $cliDigest
        wsl_distro = $WslDistro
        manifest_path_wsl = ConvertTo-TileSimWslPath $manifestPath
        deployed_at = [DateTimeOffset]::Now.ToString("o")
        validation = [ordered]@{
            tilesim_ctest = $testStatus
            source_state = "sha256:$sourceDigest"
            frontend_bridge = if ($webReused) { "reused:verified-release" } elseif ($webTestsSkipped) { "skipped:not-run" } elseif ($bridgeSourceUnchanged) { "reused:unchanged-bridge-source" } elseif ($fastPath -and $null -ne $previousManifest) { "fast:contract+bridge+compile" } else { "passed" }
            web = if ($webReused) { "reused:verified-release" } elseif ($webTestsSkipped) { "skipped:not-run" } elseif ($fastPath -and $null -ne $previousManifest) { "fast:production-build" } else { "passed" }
            backend_build = if ($backendReused) { "reused:verified-build" } else { "passed" }
        }
    }
    Write-AtomicTextFile $manifestPath ($manifest | ConvertTo-Json -Depth 6)
    $manifestWritten = $true

    if (-not $NoRestart) {
        $restartAttempted = $true
        Start-DeployedBridge
    }
    Write-Output "TileSim local backend deployed: $branch @ $revision, state $sourceDigest"
} catch {
    $deploymentError = $_
    $rollbackError = $null
    if ($manifestWritten -and $null -ne $previousManifestText) {
        Write-AtomicTextFile $manifestPath $previousManifestText
        if ($restartAttempted) {
            try {
                Start-DeployedBridge
                Write-Warning "Deployment failed; the previous deployment manifest and Bridge service were restored."
            } catch {
                $rollbackError = $_
            }
        }
    } elseif ($manifestWritten -and (Test-Path -LiteralPath $manifestPath)) {
        Remove-Item -LiteralPath $manifestPath -Force
    }
    if ($rollbackError) {
        throw "Deployment failed: $($deploymentError.Exception.Message) Rollback also failed: $($rollbackError.Exception.Message)"
    }
    throw $deploymentError
} finally {
    Remove-BridgeValidationState
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
