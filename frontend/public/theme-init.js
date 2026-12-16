(function () {
  try {
    var theme = localStorage.getItem("stockflow-theme") || "dark";
    var dark =
      theme === "dark" ||
      (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0b0d10" : "#f6f6f7");
  } catch (error) {
    document.documentElement.classList.add("dark");
  }
})();
