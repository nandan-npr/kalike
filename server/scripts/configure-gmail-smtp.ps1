$ErrorActionPreference = 'Stop'

$serverDirectory = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $serverDirectory '.env'
if (-not (Test-Path -LiteralPath $envPath -PathType Leaf)) {
  throw 'server/.env does not exist. Create it from server/.env.example before running this setup.'
}

function Assert-EmailAddress([string]$Address, [string]$Label) {
  try {
    $parsed = [System.Net.Mail.MailAddress]::new($Address)
  } catch {
    throw "$Label must be a valid email address."
  }
  if ($parsed.Address -cne $Address) {
    throw "$Label must be a plain email address without a display name."
  }
}

$smtpUser = (Read-Host -Prompt 'Gmail account email used to generate the App Password').Trim()
Assert-EmailAddress $smtpUser 'Gmail account email'

$contactTo = (Read-Host -Prompt 'Destination inbox for KALIKE contact enquiries').Trim()
Assert-EmailAddress $contactTo 'Contact destination inbox'

$secureAppPassword = Read-Host -Prompt 'Google App Password (input is hidden)' -AsSecureString
$appPasswordBstr = [IntPtr]::Zero
$appPassword = $null
try {
  $appPasswordBstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureAppPassword)
  $appPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($appPasswordBstr)
  $normalizedAppPassword = $appPassword -replace '\s', ''
  if ($normalizedAppPassword -notmatch '^[A-Za-z]{16}$') {
    throw 'The App Password must be the 16-letter Google App Password. Do not enter your normal Google password.'
  }

  $settings = [ordered]@{
    SMTP_HOST       = 'smtp.gmail.com'
    SMTP_PORT       = '587'
    SMTP_SECURE     = 'false'
    SMTP_USER       = $smtpUser
    SMTP_PASSWORD   = $normalizedAppPassword
    SMTP_FROM       = "KALIKE <$smtpUser>"
    CONTACT_TO      = $contactTo
    CLIENT_BASE_URL = 'http://localhost:5173'
  }

  $confirm = Read-Host -Prompt 'Update only these email settings in server/.env? (Y/N)'
  if ($confirm -notin @('Y', 'y')) {
    Write-Host 'No files were changed.'
    return
  }

  $content = [System.IO.File]::ReadAllText($envPath)
  $lineEnding = if ($content.Contains("`r`n")) { "`r`n" } else { "`n" }
  $hadTrailingNewline = $content.EndsWith("`n") -or $content.EndsWith("`r")
  $lines = [System.Text.RegularExpressions.Regex]::Split($content, "\r\n|\n|\r")
  if ($hadTrailingNewline -and $lines.Length -gt 0 -and $lines[-1] -eq '') {
    $lines = $lines[0..($lines.Length - 2)]
  }

  $names = @($settings.Keys)
  $assignmentPattern = '^\s*(' + (($names | ForEach-Object { [regex]::Escape($_) }) -join '|') + ')\s*='
  $written = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
  $updatedLines = [System.Collections.Generic.List[string]]::new()
  foreach ($line in $lines) {
    $match = [regex]::Match($line, $assignmentPattern)
    if ($match.Success) {
      $key = $match.Groups[1].Value
      if ($written.Add($key)) {
        $value = [string]$settings[$key]
        $updatedLines.Add("$key=`"$value`"")
      }
      continue
    }
    $updatedLines.Add($line)
  }

  foreach ($key in $settings.Keys) {
    if ($written.Add($key)) {
      $value = [string]$settings[$key]
      $updatedLines.Add("$key=`"$value`"")
    }
  }

  $updatedContent = $updatedLines -join $lineEnding
  if ($hadTrailingNewline) { $updatedContent += $lineEnding }
  $utf8WithoutBom = [System.Text.UTF8Encoding]::new($false)
  [System.IO.File]::WriteAllText($envPath, $updatedContent, $utf8WithoutBom)
  Write-Host 'Gmail SMTP settings were updated in server/.env. No credential values were displayed.'
} finally {
  if ($appPasswordBstr -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($appPasswordBstr)
  }
  if ($secureAppPassword) { $secureAppPassword.Dispose() }
  $appPassword = $null
  $normalizedAppPassword = $null
  $settings = $null
}
