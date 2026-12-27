document.getElementById("contact-form").addEventListener("submit", function (e) {
  e.preventDefault();
  const status = document.getElementById("contact-status");
  const name = document.getElementById("contact-name").value.trim();
  status.textContent = "Thank you, " + name + "! Your message has been noted.";
  status.classList.remove("hidden");
  e.target.reset();
});
