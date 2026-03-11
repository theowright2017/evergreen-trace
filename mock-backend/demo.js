// 1. Standard Function Declaration
export async function authenticateUser(username) {
  // Simulate database delay to allow React to render the PENDING state over the websocket
  await new Promise((resolve) => setTimeout(resolve, 250));
  return { id: 1, name: username };
}

// 2. Arrow Function Expression (assigned to a variable)
export const fetchUserData = async (user) => {
  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 500));
  return { data: "secret data for " + user.name };
};

// 3. Standard Function Expression (assigned to a variable)
export const processRequest = async function () {
  const user = await authenticateUser("alice");
  const data = await fetchUserData(user);
  return data;
};
// jjjsdfgergwrgrgdtt
