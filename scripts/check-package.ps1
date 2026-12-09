[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
$sourceManifest = Get-Content -LiteralPath (Join-Path $repoRoot "manifest.json") -Raw | ConvertFrom-Json
$sourceVersion = [string]$sourceManifest.version
$archivePath = Join-Path $repoRoot "dist\pdf-attachment-downloader-$sourceVersion.xpi"

if (-not (Test-Path -LiteralPath $archivePath -PathType Leaf)) {
    throw "XPI does not exist: $archivePath"
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($archivePath)

try {
    $rawEntryNames = @($archive.Entries | ForEach-Object { $_.FullName })
    foreach ($rawEntryName in $rawEntryNames) {
        if ($rawEntryName.Contains('\')) {
            throw "Package entry must use a portable forward-slash path: $rawEntryName"
        }
    }
    $entryNames = $rawEntryNames
    $requiredFiles = @("manifest.json", "bootstrap.js", "LICENSE")
    $requiredDirectories = @("content/", "locale/", "skin/")
    $forbiddenPrefixes = @("docs/", "test/", "scripts/", ".git/", "node_modules/", "docs/evidence/raw/")
    $allowedRoots = @("manifest.json", "bootstrap.js", "LICENSE", "content", "locale", "skin")

    foreach ($requiredFile in $requiredFiles) {
        if ($entryNames -notcontains $requiredFile) {
            throw "Required root file is missing: $requiredFile"
        }
    }

    foreach ($requiredDirectory in $requiredDirectories) {
        if (-not ($entryNames | Where-Object { $_.StartsWith($requiredDirectory, [System.StringComparison]::Ordinal) })) {
            throw "Required root directory is missing or empty: $requiredDirectory"
        }
    }

    foreach ($entryName in $entryNames) {
        foreach ($forbiddenPrefix in $forbiddenPrefixes) {
            if ($entryName.StartsWith($forbiddenPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                throw "Forbidden package entry: $entryName"
            }
        }

        $rootName = $entryName.Split('/')[0]
        if ($allowedRoots -notcontains $rootName) {
            throw "Unexpected top-level package entry: $entryName"
        }
    }

    $textExtensions = @(".js", ".json", ".ftl", ".svg", ".txt", ".xhtml")
    foreach ($entry in $archive.Entries) {
        if (-not $entry.Name -or ($textExtensions -notcontains [System.IO.Path]::GetExtension($entry.Name) -and $entry.FullName -ne "LICENSE")) {
            continue
        }
        $entryStream = $entry.Open()
        try {
            $memory = New-Object System.IO.MemoryStream
            try {
                $entryStream.CopyTo($memory)
                $bytes = $memory.ToArray()
            }
            finally {
                $memory.Dispose()
            }
        }
        finally {
            $entryStream.Dispose()
        }
        for ($index = 0; $index -lt ($bytes.Length - 1); $index++) {
            if ($bytes[$index] -eq 13 -and $bytes[$index + 1] -eq 10) {
                throw "Packaged text entry must use LF line endings: $($entry.FullName)"
            }
        }
    }

    $licenseStream = $archive.GetEntry("LICENSE").Open()
    try {
        $reader = New-Object System.IO.StreamReader($licenseStream)
        try {
            $archivedLicense = $reader.ReadToEnd()
        }
        finally {
            $reader.Dispose()
        }
    }
    finally {
        $licenseStream.Dispose()
    }
    $sourceLicense = [System.IO.File]::ReadAllText((Join-Path $repoRoot "LICENSE"))
    $sourceLicense = $sourceLicense.Replace("`r`n", "`n").Replace("`r", "`n")
    if ($archivedLicense -cne $sourceLicense) {
        throw "Packaged LICENSE does not match the source LICENSE"
    }

    $manifestEntry = $archive.GetEntry("manifest.json")
    if ($null -eq $manifestEntry) {
        throw "Archived manifest.json is unavailable"
    }

    $manifestStream = $manifestEntry.Open()
    try {
        $reader = New-Object System.IO.StreamReader($manifestStream)
        try {
            $archivedManifest = $reader.ReadToEnd() | ConvertFrom-Json
        }
        finally {
            $reader.Dispose()
        }
    }
    finally {
        $manifestStream.Dispose()
    }

    $fileName = [System.IO.Path]::GetFileName($archivePath)
    $match = [regex]::Match($fileName, '^pdf-attachment-downloader-(?<version>.+)\.xpi$')
    if (-not $match.Success) {
        throw "Unexpected XPI filename: $fileName"
    }
    if ($match.Groups["version"].Value -ne [string]$archivedManifest.version) {
        throw "XPI filename version does not match archived manifest version"
    }
}
finally {
    $archive.Dispose()
}

Write-Output "PACKAGE_CHECK=PASS"
Write-Output "XPI_PATH=$archivePath"
