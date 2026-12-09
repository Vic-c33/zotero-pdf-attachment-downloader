[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Assert-PathWithin {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Parent,
        [Parameter(Mandatory = $true)][string]$Label
    )

    $fullPath = [System.IO.Path]::GetFullPath($Path)
    $fullParent = [System.IO.Path]::GetFullPath($Parent).TrimEnd(
        [System.IO.Path]::DirectorySeparatorChar,
        [System.IO.Path]::AltDirectorySeparatorChar
    ) + [System.IO.Path]::DirectorySeparatorChar

    if (-not $fullPath.StartsWith($fullParent, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "$Label must remain under $fullParent"
    }
}

$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
$manifestPath = Join-Path $repoRoot "manifest.json"
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$version = [string]$manifest.version

if ($version -notmatch '^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$') {
    throw "Unsupported manifest version for package filename: $version"
}

$distRoot = Join-Path $repoRoot "dist"
$temporaryRoot = Join-Path $repoRoot ".test-tmp"
$stagingRoot = Join-Path $temporaryRoot ("xpi-stage-" + [guid]::NewGuid().ToString("N"))
$createdArchive = Join-Path $temporaryRoot ("xpi-created-" + [guid]::NewGuid().ToString("N") + ".xpi")
$temporaryArchive = Join-Path $temporaryRoot ("xpi-" + [guid]::NewGuid().ToString("N") + ".xpi")
$outputPath = Join-Path $distRoot ("pdf-attachment-downloader-$version.xpi")

Assert-PathWithin -Path $outputPath -Parent $distRoot -Label "Package output"
Assert-PathWithin -Path $stagingRoot -Parent $temporaryRoot -Label "Staging directory"
Assert-PathWithin -Path $createdArchive -Parent $temporaryRoot -Label "Created archive"
Assert-PathWithin -Path $temporaryArchive -Parent $temporaryRoot -Label "Temporary archive"

New-Item -ItemType Directory -Path $distRoot -Force | Out-Null
New-Item -ItemType Directory -Path $temporaryRoot -Force | Out-Null
New-Item -ItemType Directory -Path $stagingRoot | Out-Null

try {
    foreach ($fileName in @("manifest.json", "bootstrap.js", "LICENSE")) {
        Copy-Item -LiteralPath (Join-Path $repoRoot $fileName) -Destination $stagingRoot
    }

    foreach ($directoryName in @("content", "locale", "skin")) {
        Copy-Item -LiteralPath (Join-Path $repoRoot $directoryName) -Destination $stagingRoot -Recurse
    }

    # Git checkout settings may materialize text files with LF or CRLF. Normalize
    # package inputs so identical commits produce identical XPI bytes.
    $textExtensions = @(".js", ".json", ".ftl", ".svg", ".txt", ".xhtml")
    $utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)
    Get-ChildItem -LiteralPath $stagingRoot -Recurse -File | ForEach-Object {
        if ($textExtensions -contains $_.Extension -or $_.Name -eq "LICENSE") {
            $text = [System.IO.File]::ReadAllText($_.FullName)
            $normalizedText = $text.Replace("`r`n", "`n").Replace("`r", "`n")
            [System.IO.File]::WriteAllText($_.FullName, $normalizedText, $utf8WithoutBom)
        }
    }

    # Stable entry timestamps prevent source checkout times from changing the XPI bytes.
    $fixedTimestamp = [datetime]::SpecifyKind([datetime]"2000-01-01T00:00:00", [System.DateTimeKind]::Utc)
    Get-ChildItem -LiteralPath $stagingRoot -Recurse -Force | ForEach-Object {
        $_.LastWriteTimeUtc = $fixedTimestamp
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
        $stagingRoot,
        $createdArchive,
        [System.IO.Compression.CompressionLevel]::Optimal,
        $false
    )

    # Windows PowerShell writes backslashes into ZIP entry names. Rebuild the
    # archive in a stable order with portable paths before publishing the XPI.
    $sourceArchive = [System.IO.Compression.ZipFile]::OpenRead($createdArchive)
    try {
        $normalizedArchive = [System.IO.Compression.ZipFile]::Open(
            $temporaryArchive,
            [System.IO.Compression.ZipArchiveMode]::Create
        )
        try {
            foreach ($sourceEntry in @($sourceArchive.Entries | Sort-Object FullName)) {
                $entryName = $sourceEntry.FullName.Replace('\', '/')
                $normalizedEntry = $normalizedArchive.CreateEntry(
                    $entryName,
                    [System.IO.Compression.CompressionLevel]::Optimal
                )
                $normalizedEntry.LastWriteTime = [System.DateTimeOffset]$fixedTimestamp

                if ($sourceEntry.Name) {
                    $sourceStream = $sourceEntry.Open()
                    $normalizedStream = $normalizedEntry.Open()
                    try {
                        $sourceStream.CopyTo($normalizedStream)
                    }
                    finally {
                        $normalizedStream.Dispose()
                        $sourceStream.Dispose()
                    }
                }
            }
        }
        finally {
            $normalizedArchive.Dispose()
        }
    }
    finally {
        $sourceArchive.Dispose()
    }

    if (Test-Path -LiteralPath $outputPath) {
        Remove-Item -LiteralPath $outputPath -Force
    }
    Move-Item -LiteralPath $temporaryArchive -Destination $outputPath
}
finally {
    if (Test-Path -LiteralPath $stagingRoot) {
        Assert-PathWithin -Path $stagingRoot -Parent $temporaryRoot -Label "Staging cleanup"
        Remove-Item -LiteralPath $stagingRoot -Recurse -Force
    }
    if (Test-Path -LiteralPath $temporaryArchive) {
        Assert-PathWithin -Path $temporaryArchive -Parent $temporaryRoot -Label "Archive cleanup"
        Remove-Item -LiteralPath $temporaryArchive -Force
    }
    if (Test-Path -LiteralPath $createdArchive) {
        Assert-PathWithin -Path $createdArchive -Parent $temporaryRoot -Label "Created archive cleanup"
        Remove-Item -LiteralPath $createdArchive -Force
    }
}

Write-Output "XPI_PATH=$outputPath"
