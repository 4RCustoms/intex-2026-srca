// Terminal prompts shared by the staff account tools. Passwords are read
// with the input hidden, and only from a real terminal, never from a pipe.
const readline = require('node:readline/promises'); // Prompt for non-secret account details in the terminal.
const { stdin, stdout } = require('node:process'); // Keep terminal access explicit for password masking.

// Read a normal line for account details before enabling raw terminal input.
async function ask(question) { // Keep setup interactive so credentials are not passed on the command line.
  const prompt = readline.createInterface({ input: stdin, output: stdout }); // Use the current terminal for account fields.
  try { // Close the prompt even when input is interrupted.
    return await prompt.question(question); // Return the entered account detail to the provisioning flow.
  } finally { // Avoid leaving a dangling terminal listener.
    prompt.close(); // Release readline before switching the terminal to masked password input.
  } // Finish the prompt lifecycle after collecting one account field.
} // Finish asking for one non-secret account detail.

// Read a secret without echoing its characters into shell history or the screen.
function askHidden(question) { // Require an interactive terminal so secrets are never read from a pipe.
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') throw new Error('Run this command in an interactive terminal to enter passwords safely.'); // Fail closed when input cannot be hidden.
  stdout.write(question); // Show what the user is entering without exposing the value.
  stdin.setRawMode(true); // Disable the terminal's normal input echo while collecting the password.
  stdin.resume(); // Ensure the terminal is sending key data to this process.
  stdin.setEncoding('utf8'); // Read keypresses as text so deletion and Enter are handled predictably.
  return new Promise((resolve, reject) => { // Resolve only after one complete hidden line has been entered.
    let value = ''; // Keep the secret in process memory only for hashing.
    const finish = (error) => { // Restore normal terminal behavior on every exit path.
      stdin.removeListener('data', onData); // Stop collecting the password after completion.
      stdin.setRawMode(false); // Restore visible terminal input for the next command.
      stdout.write('\n'); // Move the next prompt onto a fresh line.
      if (error) reject(error); // Preserve cancellation instead of using a partial password.
      else resolve(value); // Return the complete secret for immediate hashing.
    }; // Finish terminal restoration before defining the key handler.
    const onData = (chunk) => { // Handle the terminal's raw key stream.
      for (const character of chunk) { // Process each key in order if several arrive together.
        if (character === '\u0003') return finish(new Error('Password entry was cancelled.')); // Honor Ctrl+C without persisting partial input.
        if (character === '\r' || character === '\n') return finish(); // End the secret when Enter is pressed.
        if (character === '\u007f' || character === '\b') { // Support backspace on common Windows and Unix terminals.
          value = value.slice(0, -1); // Remove the previous character from the in-memory secret.
          stdout.write('\b \b'); // Erase its mask from the display.
        } else if (character >= ' ') { // Ignore control keys that cannot belong in a password.
          value += character; // Add a printable character to the secret being entered.
          stdout.write('*'); // Show one mask character so the user can see input progress.
        } // Finish processing printable input or backspace for this character.
      } // Finish processing this batch of terminal characters.
    }; // Keep the key handler separate so it can be removed after submission.
    stdin.on('data', onData); // Receive masked password characters until Enter or cancellation.
  }); // Complete the promise after restoring terminal input behavior.
} // Finish reading a masked secret from the interactive terminal.

module.exports = { ask, askHidden };
