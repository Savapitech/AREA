<script lang="ts">
  import Builder from "./Builder.svelte";

  let page = $state<"login" | "builder">("login");
  let email = $state("");
  let password = $state("");
  let error = $state("");

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    error = "";
    if (!email || !password) {
      error = "Remplis tous les champs";
      return;
    }
    try {
      if (email !== "poc@area.dev") throw new Error();
      alert("Connecté !");
    } catch {
      error = "Identifiants incorrects";
    }
  }
</script>

{#if page === "builder"}
  <Builder />
{:else}
  <main>
    <button onclick={() => (page = "builder")}>Voir le builder</button>
    <h1>Connexion</h1>
    <form onsubmit={handleSubmit}>
      <label for="email">Email</label>
      <input id="email" type="email" bind:value={email} />

      <label for="password">Mot de passe</label>
      <input id="password" type="password" bind:value={password} />

      {#if error}
        <p role="alert">{error}</p>
      {/if}
      <button type="submit">Se connecter</button>
    </form>
  </main>
{/if}
